# Standard Library
import json
import os
import random
from datetime import datetime
from io import BytesIO
import pandas as pd
from pathlib import Path
from typing import Optional

# Third-Party Libraries
import mlflow
import numpy as np
import tensorflow as tf
from PIL import Image
from bson import ObjectId
from datasets import load_dataset, load_dataset_builder
import yaml

# FastAPI
from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, UploadFile
from fastapi.security import HTTPBearer
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

# Project Files
from src.model_loader import get_model, get_gate_model
from src.mongodb_client import (
    get_predictions_collection,
    get_species_info_collection,
    get_species_observations_collection,
    create_user_indexes,
    get_photos_bucket
)

# Account endpoints (sign up, sign in, sign out) live in src/account/account_routes.py.
from src.account.account_routes import account_router, get_current_user
from src.preprocessing import build_label_remap
from src.species_classifier.test_predict import(
    load_class_names,
    load_config

)

# Set up the unique username/email rules and sign-in expiry in MongoDB.
# Runs once when the API starts.
create_user_indexes()

common_name = "BirdName"

# ---- Dataset image cache ----

# These two variables hold the loaded HF dataset and a pre-built lookup table.
# They start as None and are filled in the first time someone requests a bird image.
# After that first call, every image request reuses the cached values instantly.
_hf_dataset = None
_merged_id_to_row = None  # maps merged label ID (0-524) → list of every row index for that bird

# Dataset row numbers of photos we never want to show (watermarks, bad crops, etc.).
# To find a row number, open the photo link, press F12, go to the Network tab,
# refresh, click the image request, and read "X-Dataset-Row" under Response Headers.
SKIPPED_IMAGE_ROWS = {
    252,  # ABBOTTS BOOBY photo 3, watermark
    253,
    10704,  # BAY-BREASTED WARBLER photo 4, watermark (© 2007 Lloyd Spitalnik)
    26493,  # CRANE HAWK photo 3, watermark (circular stock-photo logo)
    45061,  # HIMALAYAN BLUETAIL photo 4, watermark (Dreamstime)
    59079,  # ORNATE HAWK EAGLE photo 0, watermark (alamy repeated text)
    67977,  # ROSE BREASTED GROSBEAK photo 1, watermark (dreamstime)
    73734,  # SPOTTED CATBIRD photo 0, watermark (logo, upper-left)
    74301,  # SRI LANKA BLUE MAGPIE photo 3, watermark (alamy repeated text)
    76079,  # TAILORBIRD photo 2, watermark (© 2008 photographer credit)
}

def _build_image_index():
    """Loads the Hugging Face dataset and builds a label-to-row lookup table.

    On the first call this scans the label column of the training split to find
    the first row that belongs to each of the 525 species. No images are loaded
    during this scan — only the integer label values. The result is cached so
    every future image request skips this work entirely.

    Returns the dataset object and the lookup dict so the caller can load a
    specific row by index."""

    global _hf_dataset, _merged_id_to_row

    # If we already did this work, return the cached result immediately.
    if _merged_id_to_row is not None:
        return _hf_dataset, _merged_id_to_row

    # Pull the raw label names and the remap table from the dataset metadata.
    # load_dataset_builder only downloads the schema, not any images.
    builder = load_dataset_builder(
        "yashikota/birds-525-species-image-classification"
    )
    raw_names = builder.info.features["label"].names
    old_to_new, _ = build_label_remap(raw_names)

    # Load the training split. If the dataset is already cached on disk from
    # training, this is instant — it just memory-maps the Arrow files.
    _hf_dataset = load_dataset(
        "yashikota/birds-525-species-image-classification",
        split="train"
    )

    # Walk through every label value in the training split.
    # We only read the label column here — no image data is loaded into memory.
    # For each merged species ID we keep a list of all its row indexes, in order.
    # The first row in each list is the main bird photo (same one as before).
    index = {}
    for row_idx, raw_label_id in enumerate(_hf_dataset["label"]):
        merged_id = old_to_new[raw_label_id]
        index.setdefault(merged_id, []).append(row_idx)

    _merged_id_to_row = index
    return _hf_dataset, _merged_id_to_row


# App is creating the API application
app = FastAPI( # creat a new FastAPI server
    title="AvianVision Backend", 
    description="Backend API for bird prediction and species information",
    version="1.0.0", 
        # Adds an "Authorize" button to the /docs page so tests can send a login token.
    # auto_error=False means requests without a token (guests) still work as before.
    dependencies=[Depends(HTTPBearer(auto_error=False))]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Switch on the account endpoints.
app.include_router(account_router)

# --- Helper files ---

# Helpe to load json file for /stats
def load_json(filepath):
    with open(filepath, "r", encoding="utf-8") as file:
        return json.load(file)

# Helper to read the bird gate cut-off from configs/api_config.yaml
def load_gate_threshold():
    """Reads gate_threshold from api_config.yaml. A bird score under it means the photo is not a bird."""
    # main.py lives in api/, so the project root is one folder up
    config_path = Path(__file__).resolve().parents[1] / "configs" / "api_config.yaml"
    with open(config_path, "r", encoding="utf-8") as file:
        api_cfg = yaml.safe_load(file)
    return api_cfg["gate_threshold"]

## help to talks to mlflow
from src.mlflow_setup import(
    setup_mlflow,
    EXPERIMENT_NAME
)
# Name of the MLflow experiment that holds the bird gate runs
GATE_EXPERIMENT_NAME = "avianvision-bird-gate"


# help to talk to mlflow
def get_mlflow_status():
    setup_mlflow()

    experiment = mlflow.get_experiment_by_name(
        EXPERIMENT_NAME
    )

    if experiment:
        return {
            "status": "connected",
            "experiment": experiment.name
        }

    return {
        "status": "not connected"
    }

# help see the runs in mlflow
# experiment_name picks which MLflow experiment to read (the classifier if nothing is passed in).
# use_gate_metrics=True reads the bird gate's metric names instead of the classifier's.
def get_mlflow_runs(experiment_name=EXPERIMENT_NAME, use_gate_metrics=False):
    setup_mlflow()

    experiment = mlflow.get_experiment_by_name(
        experiment_name
    )

    runs = mlflow.search_runs(
        experiment_ids=[experiment.experiment_id]
    )

    base_model = None
    aggregation_models = []
    hyperparameter_models = []
    best_model = None

    for _, run in runs.iterrows():

        # Read the metrics with the helper that matches this model's metric names
        if use_gate_metrics:
            run_data = extract_gate_run_metrics(run)
        else:
            run_data = extract_run_metrics(run)

        run_name = run_data["run_name"].strip()

        print("RUN:", run_name)

        if run_name.endswith("-DA"):
            print("FOUND DA")
            aggregation_models.append(run_data)

        elif run_name.endswith("-HT"):
            print("FOUND HT")
            hyperparameter_models.append(run_data)

        elif run_name.endswith("-final"):
             print("FOUND Final")
             best_model = run_data

        else:
            print("FOUND BASE")
            base_model = run_data

     # sorts the top 5 best Hyperuning model
    hyperparameter_models.sort(
        key=hyperparameter_sort_key,
        reverse=True)

    top_5_hyperparameter_models = hyperparameter_models[:5]

    return {
    "base_model": base_model,
    "aggregation_models": aggregation_models,
    "top_hyperparameter_models": top_5_hyperparameter_models,

    "best_hyperparameter_model": top_5_hyperparameter_models[0],

    "best_model": best_model
    }

# help inspetes the modles metrics - Debugging
def get_first_run_metrics():
    setup_mlflow()

    experiment = mlflow.get_experiment_by_name(
        EXPERIMENT_NAME
    )

    runs = mlflow.search_runs(
        experiment_ids=[experiment.experiment_id]
    )

    first_run = runs.iloc[0]

    metrics = {}

    # NAN Valuse will not be returned at all
    for key, value in first_run.items():
        if not key.startswith("metrics."):
            continue

        if pd.isna(value):
            continue

        metrics[key] = value

    return {
        "run_name": first_run["tags.mlflow.runName"],
        "metrics": metrics
    }

# Helps handle nan in mlflow
def safe_metric(value):
    if pd.isna(value):
        return None
    return value

# help extract only the metrics we acculay wnat
def extract_run_metrics(run):
    return {
        "run_name": run["tags.mlflow.runName"],

        "train": {
            "accuracy": safe_metric(
                run.get("metrics.train_accuracy")
            ),
            "loss": safe_metric(
                run.get("metrics.train_loss")
            )
        },

        "validation": {
            "accuracy": safe_metric(
                run.get("metrics.val_accuracy")
            ),
            "f1_score": safe_metric(
                run.get("metrics.val_macro_f1")
            ),
            "loss": safe_metric(
                run.get("metrics.val_loss")
            ),
            "precision": safe_metric(
                run.get("metrics.val_macro_precision")
            ),
            "recall": safe_metric(
                run.get("metrics.val_macro_recall")
            )
        },

        "test": {
            "accuracy": safe_metric(
                run.get("metrics.test_accuracy")
            ),
            "f1_score": safe_metric(
                run.get("metrics.test_macro_f1")
            ),
            "loss": safe_metric(
                run.get("metrics.test_loss")
            )
        }
    }

# sort key for hyperparameter
def hyperparameter_sort_key(model):
    return (
        model["validation"]["accuracy"] or 0,
        model["validation"]["f1_score"] or 0,
        # the - make it where the small number wins
        -(model["validation"]["loss"] or 999) 
    )


# help extract the bird gate metrics we want.
# It uses the same layout as extract_run_metrics (train / validation / test),
# so the stats page can show both models the same way. It also adds the gate-only
# numbers: AUC, bird recall, not-bird recall, and the challenge set results.
# Any metric a run did not log comes back as None.
def extract_gate_run_metrics(run):
    return {
        "run_name": run["tags.mlflow.runName"],

        "train": {
            "accuracy": safe_metric(run.get("metrics.train_accuracy")),
            "loss": safe_metric(run.get("metrics.train_loss")),
            "auc": safe_metric(run.get("metrics.train_auc")),
            "precision": safe_metric(run.get("metrics.train_precision")),
            "recall": safe_metric(run.get("metrics.train_recall"))
        },

        "validation": {
            "accuracy": safe_metric(run.get("metrics.val_accuracy")),
            "f1_score": safe_metric(run.get("metrics.val_f1")),
            "loss": safe_metric(run.get("metrics.val_loss")),
            "precision": safe_metric(run.get("metrics.val_precision")),
            "recall": safe_metric(run.get("metrics.val_recall")),
            "auc": safe_metric(run.get("metrics.val_auc")),
            "bird_recall": safe_metric(run.get("metrics.val_bird_recall")),
            "not_bird_recall": safe_metric(run.get("metrics.val_not_bird_recall"))
        },

        "test": {
            "accuracy": safe_metric(run.get("metrics.test_accuracy")),
            "f1_score": safe_metric(run.get("metrics.test_f1")),
            "loss": safe_metric(run.get("metrics.test_loss")),
            "precision": safe_metric(run.get("metrics.test_precision")),
            "recall": safe_metric(run.get("metrics.test_recall")),
            "auc": safe_metric(run.get("metrics.test_auc")),
            "bird_recall": safe_metric(run.get("metrics.test_bird_recall")),
            "not_bird_recall": safe_metric(run.get("metrics.test_not_bird_recall"))
        },

        # Challenge set: the 438 tricky not-bird photos (planes, bats, butterflies, ...)
        "challenge": {
            "accuracy": safe_metric(run.get("metrics.challenge_accuracy")),
            "let_through": safe_metric(run.get("metrics.challenge_let_through")),
            "total": safe_metric(run.get("metrics.challenge_total"))
        }
    }

#------ Health cheeker funtions --------------

# check if conneted to mongoDB
def check_mongodb():

    try:
        collection = get_species_info_collection()

        collection.find_one()

        return True

    except Exception:
        return False
    
# Check if the model is conneted
def check_model():

    try:
        model = get_model()

        return model is not None

    except Exception:
        return False

# Check if mlflow is conneted
def check_mlflow():

    try:
        setup_mlflow()

        experiment = mlflow.get_experiment_by_name(
            EXPERIMENT_NAME
        )

        return experiment is not None

    except Exception:
        return False
    


# ------- Home ---------

def _build_fun_fact(doc: dict) -> str | None:
    """Builds a single fun-fact sentence from a species_info MongoDB document.

    Tries two sources — diet and Wikipedia — and picks one at random from
    whichever sources actually have data. Returns None if neither has anything."""

    possible_facts = []

    # Diet fact — if the top prey item is known, turn it into a short sentence.
    top_prey = (doc.get("diet") or {}).get("top_prey") or []
    if top_prey:
        prey_name = top_prey[0].get("prey", "")
        if prey_name:
            possible_facts.append(
                f"This species primarily feeds on {prey_name.lower()}."
            )

    # Wikipedia fact — the description field is already a short one-liner.
    wiki_desc = (doc.get("wikipedia") or {}).get("description", "")
    if wiki_desc:
        possible_facts.append(wiki_desc)

    return random.choice(possible_facts) if possible_facts else None


# calulating/ gathering data for the home endpoint
def get_home_data():

    species_collection = get_species_info_collection()

    observation_collection = (
        get_species_observations_collection()
    )

    prediction_collection = (
        get_predictions_collection()
    )

    mlflow_data = get_mlflow_runs()

    best_model = mlflow_data["best_model"]

    species_count = (
        species_collection.count_documents({})
    )

    observation_count = (
        observation_collection.count_documents({})
    )

    prediction_count = (
        prediction_collection.count_documents({})
    )

    countries = (
        observation_collection.distinct("country")
    )

    years = (
        observation_collection.distinct("year")
    )

    # ----- Featured Bird -----

    # Pick one random species document from the collection using MongoDB's $sample.
    # This returns a different bird every time the home page loads.
    sample = list(
        species_collection.aggregate([{"$sample": {"size": 1}}])
    )

    featured_bird = None

    if sample:
        doc = sample[0]

        # Build a fun fact from whichever data sources have content for this bird.
        fun_fact = _build_fun_fact(doc)

        featured_bird = {
            "species_label": doc.get("species_label"),
            "scientific_name": doc.get("scientific_name"),
            "fun_fact": fun_fact
        }

    return {
        "project": {
            "name": "AvianVision"
        },

        "dataset": {
            "species_count": species_count,
            "observation_count": observation_count
        },

        "coverage": {
            "country_count": len(countries),

            "year_range": {
                "min": min(years) if years else None,
                "max": max(years) if years else None
                }

        },

        "model": {
            "accuracy":
                best_model["test"]["accuracy"],

            "f1_score":
                best_model["test"]["f1_score"],

            "loss":
                best_model["test"]["loss"]
        },

        "predictions": {
            "total_predictions":
                prediction_count,

            "top_predicted_species": None
        },

        "featured_bird": featured_bird
    }





# ---  Endpoints  ---

# /health Endpoint retunes a message talking about if all the projects parts are conneted and online
@app.get("/health") 
def health():

        # Sends data back to the user
    mongodb_ok = check_mongodb()
    mlflow_ok = check_mlflow()
    model_ok = check_model()

    overall_ok = (
        mongodb_ok and
        mlflow_ok and
        model_ok
    )

    return {
        "status": (
            "healthy"
            if overall_ok
            else "unhealthy"
        ),

        "services": {
            "application": "AvianVision",
            "api": True,
            "mongodb": mongodb_ok,
            "mlflow": mlflow_ok,
            "model": model_ok
        }
    }
    

# /home Endpoint returns the project home page, this is where users starts
@app.get("/home")
def home():
    return get_home_data()


# /stats Endpoint returns the model stats and model metrics
@app.get("/stats")
def model_stats():
    return {
        "defintions": {
            "metrics": load_json("api/data/metrics.json"),
            "aggregations": load_json("api/data/aggregations.json"),
            "hyperparameters": load_json("api/data/hyperparameters.json"),
            "model_types": load_json("api/data/model_types.json")
        },
         "mlflow": get_mlflow_runs(),
         # Same layout as "mlflow", but read from the bird gate experiment
         "gate_mlflow": get_mlflow_runs(GATE_EXPERIMENT_NAME, use_gate_metrics=True)
            
    }


# /species Endpoint returns graphs/tables/maps about different birds
@app.get("/species")
def species():
    collection = get_species_info_collection()

    species = list(
        collection.find(
            {},
            {
                "_id": 0,
                "species_label": 1,
                "scientific_name": 1,
                "taxonomy.family": 1,
                "conservation.status_label": 1,
                "conservation.population_trend": 1,
                "migration.total_sightings": 1,
            }
        )
    )

    return {
        "species_count": len(species),
        "species": species
    }


# /predict Endpoint returns the model prediction
@app.post("/predict")
def predict(
    file: UploadFile = File(...),
    # Login token from the dashboard ("Bearer <token>"), sent when someone is signed in
    authorization: Optional[str] = Header(None),
    # Random guest ID from the dashboard (header name: X-Guest-Id), used when nobody is signed in
    x_guest_id: Optional[str] = Header(None)
):

    # ----- Validate File -----

    if file.content_type not in [
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp"
    ]:
        return {
            "error": "Only JPG, PNG, and WEBP images are supported."
        }

    # ----- Load Config -----

    image_size, threshold, spread_threshold = load_config()

    # ----- Preprocess Image -----

        # Read the uploaded file once and keep the bytes, so the same photo can be
    # used by the model now and saved in GridFS later.
    image_bytes = file.file.read()

    image = Image.open(BytesIO(image_bytes)).convert("RGB")

    img_array = np.array(image)

    img_tensor = tf.cast(
        img_array,
        tf.float32
    )

    img_tensor = tf.image.resize(
        img_tensor,
        [image_size, image_size]
    )

    img_tensor = tf.expand_dims(
        img_tensor,
        axis=0
    )

    # ----- Bird Gate Check -----

    # Run the bird gate before the species classifier. It gives one score from
    # 0 to 1 for how likely the photo is a bird. If the score is under the gate
    # threshold, the photo is not a bird, so we stop here: the species classifier
    # does not run and nothing is saved to the predictions collection.
    gate_threshold = load_gate_threshold()

    gate_model = get_gate_model()

    bird_score = float(
        gate_model.predict(img_tensor, verbose=0)[0][0]
    )

    if bird_score < gate_threshold:
        return {
            "prediction": {
                "species_label": "UNKNOWN",
                "confidence": bird_score,
                "accepted": False,
                "reason": "not_a_bird",
                "bird_score": bird_score
            },
            "bird": None
        }

    # ----- Run Prediction -----

    model = get_model()

    predictions = model.predict(
        img_tensor,
        verbose=0
    )

    top_index = int(
        np.argmax(predictions[0])
    )

    confidence = float(
        predictions[0][top_index]
    )

    # ----- Convert Prediction To Species -----
    current_time = datetime.now()

    class_names = load_class_names()

    predicted_label = class_names[top_index]
    
    top_5_indices = np.argsort(
        predictions[0]
    )[-5:][::-1]

    top_5_predictions = []

    for index in top_5_indices:
        top_5_predictions.append({
            "species_label": class_names[index],
            "confidence": float(
                predictions[0][index]
            )
        })

    # ----- Spread Check -----

    # Add up the confidence scores for predictions #2 through #5.
    # If the total is above the spread threshold, the model's confidence is too
    # scattered across different species — this usually means the image is not a bird.
    # NOTE: This check catches uncertain OOD images (spread predictions) but cannot
    # catch falsely confident OOD images where one wrong class dominates (e.g., an
    # airplane predicted as a specific bird at 95%+). That case is now handled
    # by the bird gate check above.
    spread = sum(p["confidence"] for p in top_5_predictions[1:])

    if spread > spread_threshold:
        return {
            "prediction": {
                "species_label": "UNKNOWN",
                "confidence": confidence,
                "accepted": False
            },
            "bird": None
        }

    # ----- Confidence Check -----

    if confidence < threshold:
        return {
            "prediction": {
                "species_label": "UNKNOWN",
                "confidence": confidence,
                "accepted": False
            },
            "bird": None
        }

    # ----- Lookup Bird Information -----

    collection = get_species_info_collection()

    bird_info = collection.find_one(
        {"species_label": predicted_label}
    )

    if bird_info:
        bird_info.pop("_id", None)


    # ----- Who Made This Prediction -----

    # If the login token belongs to a signed-in user, save their user ID.
    # Otherwise save the guest ID the browser sent (cut to 64 characters so
    # nobody can store a huge value). If neither was sent, both stay None,
    # the same as the old predictions made before accounts existed.
    user = get_current_user(authorization)

    if user is not None:
        user_id = str(user["_id"])
        guest_id = None
    else:
        user_id = None
        guest_id = x_guest_id.strip()[:64] if x_guest_id and x_guest_id.strip() else None


    # ----- Save Prediction -----

    predictions_collection = (
        get_predictions_collection()
    )

    # Make the prediction's id now, so the photo and the prediction can point at each other.
    prediction_id = ObjectId()

    # Save the uploaded photo in GridFS. Its metadata says which prediction it belongs to
    # and who uploaded it (a user ID, or a guest ID for guests).
    photo_id = get_photos_bucket().put(
        image_bytes,
        filename=file.filename,
        metadata={
            "prediction_id": str(prediction_id),
            "user_id": user_id,
            "guest_id": guest_id,
            "content_type": file.content_type,
            "uploaded_at": current_time
        }
    )

    predictions_collection.insert_one({
    "_id":
        prediction_id,

    "species_label": predicted_label,

    "scientific_name":
        bird_info.get("scientific_name"),

    "confidence":
        confidence,

    "top_5_predictions":
        top_5_predictions,

    "month":
        current_time.month,

    "year":
        current_time.year,

    "country":
        None,

    "timestamp":
        current_time,
        
    "user_id":
        user_id,

    "guest_id":
        guest_id,
     
    "photo_id":
        str(photo_id)    
})

    # ----- Return Result -----

    return {
        "prediction": {
            "species_label": predicted_label,
            "confidence": confidence,
            "accepted": True,
            "top_5_predictions": top_5_predictions
        },
        "bird": bird_info
    }

# /predictions/recent returns the most recently predicted birds, newest first, with no repeats
@app.get("/predictions/recent")
def get_recent_predictions(
    count: int = Query(default=6, ge=1, le=6),
    # Login token from the dashboard ("Bearer <token>"); guests send none
    authorization: Optional[str] = Header(None)
):
    """Returns up to `count` (1 to 6, default 6) different species the user predicted most recently.

    If the same bird was predicted more than once, it only shows up once,
    using the time of its newest prediction. UNKNOWN results are skipped."""

    collection = get_predictions_collection()

    # Only signed-in users have recent predictions. Guests get an empty list,
    # so the pages fall back to a random bird just like when there are no predictions.
    user = get_current_user(authorization)
    if user is None:
        return {"count": 0, "predictions": []}

    recent = list(collection.aggregate([
        # Skip any saved prediction with no species or an UNKNOWN label
                # Only this user's predictions, skipping any with no species or an UNKNOWN label
        {"$match": {"user_id": str(user["_id"]), "species_label": {"$nin": [None, "UNKNOWN"]}}},

        # Put the newest predictions first
        {"$sort": {"timestamp": -1}},

        # Combine repeats into one row per species, keeping its newest time
        {"$group": {
            "_id": "$species_label",
            "scientific_name": {"$first": "$scientific_name"},
            "last_predicted": {"$first": "$timestamp"}
        }},

        # Sort the combined rows newest first again, then keep only `count` of them
        {"$sort": {"last_predicted": -1}},
        {"$limit": count},

        # Rename _id back to species_label for the dashboard
        {"$project": {
            "_id": 0,
            "species_label": "$_id",
            "scientific_name": 1,
            "last_predicted": 1
        }}
    ]))

    return {
        "count": len(recent),
        "predictions": recent
    }

# /predictions/{prediction_id}/photo returns the photo uploaded for one prediction,
# but only to the signed-in user who made that prediction
@app.get("/predictions/{prediction_id}/photo")
def get_prediction_photo(
    prediction_id: str,
    # Login token from the dashboard ("Bearer <token>")
    authorization: Optional[str] = Header(None)
):
    """Streams the saved photo for one of the signed-in user's predictions.
    Guests, other users, and unknown ids all get an error, so nobody can see
    a photo that isn't theirs."""

    # ----- Who Is Asking -----

    # Only signed-in users can see saved photos.
    user = get_current_user(authorization)
    if user is None:
        raise HTTPException(status_code=401, detail="Please sign in first.")

    # ----- Find The Prediction -----

    # A prediction id must be a valid MongoDB id (24 letters and numbers).
    if not ObjectId.is_valid(prediction_id):
        raise HTTPException(status_code=404, detail="Photo not found.")

    # Look for the prediction, but only among this user's own predictions.
    prediction = get_predictions_collection().find_one({
        "_id": ObjectId(prediction_id),
        "user_id": str(user["_id"])
    })

    # Not found, not theirs, or an old prediction saved before photos were kept.
    if prediction is None or not prediction.get("photo_id"):
        raise HTTPException(status_code=404, detail="Photo not found.")

    # ----- Load And Send The Photo -----

    # Read the photo from GridFS using the id saved on the prediction.
    try:
        photo = get_photos_bucket().get(ObjectId(prediction["photo_id"]))
    except Exception:
        raise HTTPException(status_code=404, detail="Photo not found.")

    # Send it back with the file type it was uploaded as (JPG, PNG or WEBP).
    content_type = (photo.metadata or {}).get("content_type") or "image/jpeg"

    return StreamingResponse(
        BytesIO(photo.read()),
        media_type=content_type
    )

# /predictions/mine returns the signed-in user's own predictions (their records), newest first
@app.get("/predictions/mine")
def get_my_predictions(
    # How many records to send back at once (newest first)
    limit: int = Query(default=20, ge=1, le=100),
    # How many of the newest records to skip, for a "Show more" button
    skip: int = Query(default=0, ge=0),
    # Login token from the dashboard ("Bearer <token>")
    authorization: Optional[str] = Header(None)
):
    """Returns one page of the signed-in user's saved predictions, newest first.
    Each record has the prediction id (used to load its photo), the species,
    the confidence, when it was made, and whether a photo was saved with it.
    Guests get an error, because records are only for signed-in users."""

    # ----- Who Is Asking -----

    user = get_current_user(authorization)
    if user is None:
        raise HTTPException(status_code=401, detail="Please sign in first.")

    # ----- Find This User's Predictions -----

    collection = get_predictions_collection()

    # Only this user's predictions, skipping any with no species or an UNKNOWN label
    query = {
        "user_id": str(user["_id"]),
        "species_label": {"$nin": [None, "UNKNOWN"]}
    }

       # One record per bird: MongoDB sorts this user's predictions newest first,
    # keeps only the newest prediction of each species, then cuts out one page.
    # "$facet" gets the page and the total number of birds in one trip.
    pipeline = [
        {"$match": query},
        {"$sort": {"timestamp": -1}},
        # Group by bird; "$first" = the newest prediction of that bird (because of the sort above)
        {"$group": {"_id": "$species_label", "newest": {"$first": "$$ROOT"}}},
        # Put each newest prediction back as a normal document
        {"$replaceRoot": {"newRoot": "$newest"}},
        # Grouping loses the order, so sort newest first again
        {"$sort": {"timestamp": -1}},
        {"$facet": {
            "page": [{"$skip": skip}, {"$limit": limit}],
            "count": [{"$count": "total"}]
        }}
    ]
    result = list(collection.aggregate(pipeline))[0]

    # Number of different birds, so the dashboard knows whether to show "Show more"
    total = result["count"][0]["total"] if result["count"] else 0

    # Just this page of birds
    documents = result["page"]

    # ----- Build The Response -----

    records = []
    for doc in documents:
        records.append({
            "prediction_id": str(doc["_id"]),
            "species_label": doc.get("species_label"),
            "scientific_name": doc.get("scientific_name"),
            "confidence": doc.get("confidence"),
            # The model's top 5 guesses, so the Predict page can redraw its bars
            "top_5_predictions": doc.get("top_5_predictions", []),
            "timestamp": doc.get("timestamp"),
            # Old predictions made before photos were saved have no photo
            "has_photo": bool(doc.get("photo_id"))
        })

    return {
        "total": total,
        "count": len(records),
        "records": records
    }

# /birds/random returns N randomly selected birds for use in slideshows
@app.get("/birds/random")
def get_random_birds(count: int = Query(default=6, ge=1, le=10)):
    """Returns a list of randomly selected bird species for the slideshow.

    The count parameter controls how many birds are returned (1–10, default 6).
    Each bird includes its species label, scientific name, and a one-sentence fun fact.
    Call this endpoint once — do not call it once per bird."""

    # ----- Sample Random Birds -----

    # MongoDB's $sample stage picks the requested number of documents at random.
    # Each call to this endpoint returns a different set of birds.
    species_collection = get_species_info_collection()

    sample = list(
        species_collection.aggregate([{"$sample": {"size": count}}])
    )

    # ----- Build Response -----

    # For each sampled document, pull out the three fields the slideshow needs.
    birds = []
    for doc in sample:
        birds.append({
            "species_label": doc.get("species_label"),
            "scientific_name": doc.get("scientific_name"),
            "fun_fact": _build_fun_fact(doc)
        })

    return {"birds": birds}


# /bird/common_name returns info for one bird
@app.get("/bird/{species_label}")
def get_bird(species_label: str):
    info_collection = get_species_info_collection()
    observation_collection = get_species_observations_collection()

    bird_info = info_collection.find_one(
        {"species_label": species_label.upper()}
    )

    if bird_info is None:
        return {
            "error": "Bird not found"
        }

    bird_info.pop("_id", None)


    observations = list(
        observation_collection.find(
            {"species_label": species_label},
            {"_id": 0}
        )
    )

    return {
        "bird": bird_info,
        "observation_count": len(observations),
        "observations": observations
    }


# /bird/{species_label}/image returns a representative photo for one species
@app.get("/bird/{species_label}/image")
def get_bird_image(species_label: str, photo: int = Query(default=0, ge=0, le=4)):
    """Streams a JPEG image of the requested bird species from the dataset.

    Looks up the species name in the 525-class label list to get its merged
    label ID, then uses the pre-built row index to load just that one image
    from the cached Hugging Face dataset and returns it as a JPEG stream."""

    # ----- Find the Merged Label ID -----

    # Load the 525-class name list and search for the requested species.
    # The position of the name in this list is its merged label ID.
    class_names = load_class_names()
    target = species_label.upper().strip()

    merged_id = None
    for i, name in enumerate(class_names):
        if name.upper() == target:
            merged_id = i
            break

    # If the name isn't in the label list, this species doesn't exist in the dataset.
    if merged_id is None:
        raise HTTPException(
            status_code=404,
            detail=f"Species '{species_label}' not found in the dataset."
        )

    # ----- Look Up the Row Index -----

    # Build (or retrieve from cache) the merged-label-ID → row-index lookup table.
    dataset, id_to_row = _build_image_index()

    # Make sure we actually have a row for this species.
    if merged_id not in id_to_row:
        raise HTTPException(
            status_code=404,
            detail=f"No image found for '{species_label}'."
        )

    # ----- Load and Stream the Image -----
    # ----- Pick Which Photo to Send -----

    # All the row indexes for this bird, in dataset order.
    rows = id_to_row[merged_id]

    if photo == 0:
        # Photo 0 is the main bird photo: always the first row, same as before.
        row_idx = rows[0]
    else:
        # Photos 1-4 are plumage photos. They come from the other rows only,
        # so they never repeat the main bird photo.
                # Also leave out any rows on the skip list (watermarks, etc.).
        other_rows = [r for r in rows[1:] if r not in SKIPPED_IMAGE_ROWS]

        # Spread the 4 picks out across the bird's images so they are not
        # all near each other (nearby rows often look alike).
        step = max(len(other_rows) // 4, 1)
        position = (photo - 1) * step

        # If this bird does not have enough images, there is no photo to send.
        if position >= len(other_rows):
            raise HTTPException(
                status_code=404,
                detail=f"No photo {photo} for '{species_label}'."
            )
        row_idx = other_rows[position]

    # Load just the one dataset row we need — the HF library reads only that
    # record from the Arrow cache, so no other images are touched.
    image = dataset[row_idx]["image"]
    
        # Print which dataset row this photo came from, so bad photos
    # (like ones with watermarks) can be added to SKIPPED_IMAGE_ROWS.
    print(f"[image] {species_label} photo {photo} -> dataset row {row_idx}")

    # Convert the PIL image to JPEG bytes, then send them back as a streaming response.
    # Converting to RGB first handles any greyscale or RGBA images in the dataset.
    buffer = BytesIO()
    image.convert("RGB").save(buffer, format="JPEG")
    buffer.seek(0)

        # Send the dataset row number in a header so a bad photo (for example one
    # with a watermark) can be found and added to SKIPPED_IMAGE_ROWS.
    return StreamingResponse(
        buffer,
        media_type="image/jpeg",
        headers={"X-Dataset-Row": str(row_idx)}
    )

# /occurrences returns bird Occurrences data
# this endpoint is used for the maps and graphs
@app.get("/occurrences")
def get_occurrences():
    collection = get_species_observations_collection()
    occurrences = list(
        collection.aggregate([
            {
                "$group": {
                    "_id": {
                        "species_label": "$species_label",
                        "country": "$country",
                        "scientific_name": "$scientific_name",
                        "month": "$month",
                        "year": "$year"
                    },
                    "avg_lat": {"$avg": "$lat"},
                    "avg_lon": {"$avg": "$lon"},
                    "occurrence_count": {"$sum": 1}
                }
            },
            {
                "$project": {
                    "_id": 0,
                    "species_label": "$_id.species_label",
                    "country": "$_id.country",
                    "scientific_name": "$_id.scientific_name",
                    "month": "$_id.month",
                    "year": "$_id.year",
                    "avg_lat": 1,
                    "avg_lon": 1,
                    "occurrence_count": 1
                }
            }
        ])
    )

    return {
            "occurrence_count": len(occurrences),
            "occurrences": occurrences
    }
