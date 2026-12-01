# mongodb_client.py
#
# Purpose: Handles connecting to MongoDB Atlas using the connection string stored
# in the project's .env file. Other scripts import the collection getter functions
# from this file whenever they need to read from or write to MongoDB.
#
# Five collections are used:
#   species_info         — one document per species (taxonomy, conservation, diet, etc.)
#   species_observations — one document per individual GBIF sighting record
#   predictions          — one document per photo the model has classified
#   users                — one document per account (hashed password, never the real one)
#   sessions             — one document per sign-in (login token and the user it belongs to)
#   photos (GridFS)      — uploaded photos, one per saved prediction (photos.files + photos.chunks)

# Usage: Import the getter for the collection you need (for example
# get_predictions_collection() or get_users_collection()) in any script
# that needs to interact with MongoDB.

import os

from dotenv import load_dotenv
from pymongo import MongoClient
import gridfs

def get_species_info_collection():
    """Connects to MongoDB Atlas and returns the species_info collection.
    This collection holds one document per bird species with all enrichment
    data: taxonomy, conservation status, diet, aggregated migration summary,
    and Wikipedia content."""

    # Load the .env file so the MongoDB connection string is available.
    load_dotenv()

    # Read the connection string from the environment.
    # This string contains the username, password, and cluster address — never hardcoded here.
    uri = os.getenv("MONGODB_URI")

    # Connect to MongoDB Atlas using the connection string.
    client = MongoClient(uri)

    # Navigate to the avianvision database, then to the species_info collection.
    # Database and collection names are case-sensitive in MongoDB.
    collection = client["avianvision"]["species_info"]

    return collection


def get_species_observations_collection():
    """Connects to MongoDB Atlas and returns the species_observations collection.
    This collection holds one document per individual GBIF sighting record —
    there can be hundreds of records per species, each with a lat/lon, country,
    and date."""

    # Load the .env file so the MongoDB connection string is available.
    load_dotenv()

    # Read the connection string from the environment.
    uri = os.getenv("MONGODB_URI")

    # Connect to MongoDB Atlas using the connection string.
    client = MongoClient(uri)

    # Navigate to the avianvision database, then to the species_observations collection.
    collection = client["avianvision"]["species_observations"]

    return collection


def get_predictions_collection():
    """Connects to MongoDB Atlas and returns the predictions collection.
    This collection holds one document per photo the model has classified:
    the predicted species, its confidence, the top 5 guesses, and when it was made."""

    # Load the .env file so the MongoDB connection string is available.
    load_dotenv()

    # Read the connection string from the environment.
    uri = os.getenv("MONGODB_URI")

    # Connect to MongoDB Atlas using the connection string.
    client = MongoClient(uri)

    # Navigate to the avianvision database, then to the predictions collection.
    collection = client["avianvision"]["predictions"]

    return collection

def get_users_collection():
    """Connects to MongoDB Atlas and returns the users collection.
    This collection holds one document per account: username, email,
    first and last name, optional birthday (month and day only),
    the hashed password and its salt, and when the account was made.
    The real password is never saved here."""

    # Load the .env file so the MongoDB connection string is available.
    load_dotenv()

    # Read the connection string from the environment.
    uri = os.getenv("MONGODB_URI")

    # Connect to MongoDB Atlas using the connection string.
    client = MongoClient(uri)

    # Navigate to the avianvision database, then to the users collection.
    # MongoDB creates this collection on its own the first time a user is saved.
    collection = client["avianvision"]["users"]

    return collection

def get_sessions_collection():
    """Connects to MongoDB Atlas and returns the sessions collection.
    This collection holds one document per sign-in: the login token the
    browser sends back with each request, the id of the user it belongs to,
    and when it was made (so old sign-ins can expire).
    Signing out deletes that one document; the user's account is not touched."""

    # Load the .env file so the MongoDB connection string is available.
    load_dotenv()

    # Read the connection string from the environment.
    uri = os.getenv("MONGODB_URI")

    # Connect to MongoDB Atlas using the connection string.
    client = MongoClient(uri)

    # Navigate to the avianvision database, then to the sessions collection.
    # MongoDB creates this collection on its own the first time someone signs in.
    collection = client["avianvision"]["sessions"]

    return collection

def create_user_indexes():
    """Sets up the rules MongoDB enforces on the users and sessions collections.
    It is safe to run every time the API starts: if a rule already exists,
    MongoDB leaves it alone."""

    # Get the two collections the rules belong to.
    users = get_users_collection()
    sessions = get_sessions_collection()

    # No two accounts can share a username.
    users.create_index("username", unique=True)

    # No two accounts can share an email (emails are saved in lowercase).
    users.create_index("email", unique=True)

    # Each login token must be unique so it always points to one sign-in.
    sessions.create_index("token", unique=True)

    # Sign-ins are deleted automatically 24 hours after they were made,
    # so a forgotten sign-in does not stay valid forever.
    sessions.create_index("created_at", expireAfterSeconds=86400)

def get_photos_bucket():
    """Connects to MongoDB Atlas and returns the GridFS storage for uploaded photos.
    Each photo is stored in two collections MongoDB creates on its own:
    photos.files (one document per photo, with its metadata) and
    photos.chunks (the photo's bytes, split into pieces)."""

    # Load the .env file so the MongoDB connection string is available.
    load_dotenv()

    # Read the connection string from the environment.
    uri = os.getenv("MONGODB_URI")

    # Connect to MongoDB Atlas using the connection string.
    client = MongoClient(uri)

    # Use the avianvision database, with "photos" as the name of the file storage.
    bucket = gridfs.GridFS(client["avianvision"], collection="photos")

    return bucket