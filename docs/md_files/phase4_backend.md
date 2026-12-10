# Phase 4 — Backend

**Status:** Complete

---

## Overview

Phase 4 focuses on building the backend of AvianVision using FastAPI. This includes 
creating all API endpoints, connecting MongoDB Atlas for storing prediction results, 
and integrating the trained EfficientNetB0 model and enrichment pipeline into a 
single working backend system.

---

## Main Tasks

- [X] Set up FastAPI
- [X] Create initial API endpoints (/predict, /birds, /species, /stats, /health)
- [X] Connect MongoDB Atlas to FastAPI
- [X] Begin connecting the EfficientNetB0 model to FastAPI
- [X] Finish and test all FastAPI endpoints
- [X] Verify predictions are saved correctly to MongoDB Atlas
- [X]Test the full pipeline end-to-end
- [X] Document the backend
- [X] Create Phase 5 design

---

## Dependencies

- Phase 2 must be complete — the registered model must be ready to connect
- Phase 3 must be complete — the enrichment pipeline must be ready to connect
- MongoDB Atlas account must be active

---

## Tools & Libraries

| Tool / Library | Purpose |
|---------------|---------|
| FastAPI | Building and serving the backend API |
| MongoDB Atlas | Storing prediction results and submission data |
| Python | Backend scripting |
| EfficientNetB0 (MLflow) | Loaded model for making predictions |
| Uvicorn | Running the FastAPI server |

---

## Key Decisions

**Decision:** Use FastAPI as the backend framework
**Reason:** FastAPI is lightweight, fast, and well suited for serving machine learning 
models. It has built-in support for automatic API documentation and integrates cleanly 
with Python-based ML workflows.

**Decision:** Use MongoDB Atlas for storing predictions
**Reason:** Prediction results are unstructured and vary depending on species and 
enrichment data availability. MongoDB's document-based structure handles this 
variability better than a relational database would.

**Decision:** Create five initial API endpoints (/predict, /birds, /species, /stats, /health)
**Reason:** These endpoints cover the core functionality needed for the frontend — 
making predictions, retrieving species information, viewing stats, and checking 
system health.

---

## Known Risks & Mitigations

**Risk:** Model inference is too slow when called through the API
**Mitigation:** Load the model once at server startup rather than reloading it 
on every request. If speed is still an issue, explore caching recent predictions.

**Risk:** MongoDB Atlas connection fails in certain environments
**Mitigation:** Test the connection early in Phase 4 before building dependent 
endpoints. Store connection strings securely in the .env file.

**Risk:** Enrichment pipeline query adds too much latency to the /predict endpoint
**Mitigation:** Enrichment data is pre-loaded into MongoDB Atlas for all 525 species, so the pipeline queries MongoDB rather than calling external APIs on every prediction.

**Risk:** End-to-end pipeline testing reveals issues from earlier phases
**Mitigation:** Week 4 buffer time is available if Phase 2 or 3 issues surface 
during backend integration testing.

---

## Results & Notes

Phase 4 was completed during Weeks 5–7. FastAPI was set up and all endpoints were built, tested, and connected to the full pipeline.

**Endpoints**
- /predict — Takes an uploaded image, runs it through the bird gate model and then the species classifier, and returns the prediction, confidence score, and enrichment data.
- /birds — Returns detailed information about a specific bird species from MongoDB.
- /species — Returns the full list of species.
- /stats — Returns model experiment statistics from MLflow, including the top 5 best-performing hypertuning models.
- /health — Returns the API health status.
- /home — Returns bird data used by the homepage slideshow.
- /bird-image — Returns bird images for the dashboard.

**Prediction Checks**
Two checks are applied before returning a prediction. First, the bird gate model runs to confirm the image is a bird. Second, if the top-5 prediction confidence is spread by more than 20%, the result is flagged as unknown.

**Results**
All endpoints were tested and work correctly. Predictions are saved to MongoDB Atlas. The full pipeline — gate model, species classifier, enrichment lookup, and MongoDB storage — was tested end-to-end.

---

*Last updated: 2026-12-08*