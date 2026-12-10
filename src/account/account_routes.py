# account_routes.py
#
# Purpose: Handles user accounts for AvianVision: signing up, signing in,
# checking who is signed in, and signing out. The endpoints live on a FastAPI
# router that api/main.py switches on with app.include_router().
#
# Passwords are never saved. Each password is scrambled (hashed) with a random
# salt using Python's built-in hashlib, and only the hash and salt are saved.
import calendar
import hashlib
import hmac
import os
import re
import secrets
from datetime import datetime, timezone
from typing import Optional

from bson import ObjectId
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError

from src.mongodb_client import get_sessions_collection, get_users_collection


# ---------------------------------------------------------------------------
# Password settings
# ---------------------------------------------------------------------------

# How many times the password is scrambled. More rounds make guessing slower.
HASH_ROUNDS = 600_000

# Shortest password allowed.
MIN_PASSWORD_LENGTH = 8

# Special characters a password can use to meet the "1 special character" rule.
SPECIAL_CHARACTERS = "#$%^&!@?<>+*"

# ---------------------------------------------------------------------------
# Name and username rules
# ---------------------------------------------------------------------------

# First and last names: letters, with single spaces, hyphens or apostrophes
# between them (Mary-Jane, O'Brien, Van Der Berg). Both ' and ’ count, because
# phones often type the curly one.
NAME_PATTERN = r"[A-Za-z]+([ '’-][A-Za-z]+)*"

# Usernames: letters, numbers and underscores only (bird_bro24). No spaces or symbols.
USERNAME_PATTERN = r"[A-Za-z0-9_]+"

# ---------------------------------------------------------------------------
# Password helpers
# ---------------------------------------------------------------------------

def check_password_rules(password):
    """Checks a new password against the sign-up rules.
    Returns a list of the rules the password breaks.
    An empty list means the password is OK."""

    # Collect every rule the password fails, so the user sees them all at once.
    problems = []

    # At least 8 characters long.
    if len(password) < MIN_PASSWORD_LENGTH:
        problems.append(f"Password must be at least {MIN_PASSWORD_LENGTH} characters long.")

    # At least one lowercase letter.
    if not re.search(r"[a-z]", password):
        problems.append("Password must have at least 1 lowercase letter.")

    # At least one number.
    if not re.search(r"[0-9]", password):
        problems.append("Password must have at least 1 number.")

    # At least one special character from the allowed list.
    if not any(character in SPECIAL_CHARACTERS for character in password):
        problems.append(f"Password must have at least 1 special character ({SPECIAL_CHARACTERS}).")

    return problems


def hash_password(password):
    """Scrambles a new password with a fresh random salt.
    Returns the hash and the salt as hex text so both can be saved in MongoDB."""

    # Make a random 16-byte salt, different for every password.
    salt = os.urandom(16)

    # Scramble the password together with the salt.
    password_hash = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, HASH_ROUNDS)

    # Turn both into plain text so they can be stored.
    return password_hash.hex(), salt.hex()


def check_password(password, saved_hash, saved_salt):
    
    """Checks a typed password at sign-in.
    Scrambles it with the user's saved salt and compares it to the saved hash.
    Returns True if they match."""

    # Scramble the typed password the same way it was scrambled at sign-up.
    typed_hash = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(saved_salt), HASH_ROUNDS
    )

    # Compare in a way that takes the same time whether or not they match,
    # so the time taken gives nothing away.
    return hmac.compare_digest(typed_hash.hex(), saved_hash)


# ---------------------------------------------------------------------------
# Router
# ---------------------------------------------------------------------------

# Group of account endpoints. api/main.py switches them on with
# app.include_router(account_router).
account_router = APIRouter()


# ---------------------------------------------------------------------------
# Request shapes (what the dashboard sends)
# ---------------------------------------------------------------------------

class SignUpRequest(BaseModel):
    """What the dashboard sends to make a new account.
    Birthday is optional: send both month and day, or neither."""

    username: str
    email: str
    password: str
    first_name: str
    last_name: str
    birth_month: Optional[int] = None
    birth_day: Optional[int] = None

class SignInRequest(BaseModel):
    """What the dashboard sends to sign in.
    login can be either the username or the email."""

    login: str
    password: str


# ---------------------------------------------------------------------------
# Sign-in token helper
# ---------------------------------------------------------------------------

def create_session(user_id):
    """Makes a new login token for a user and saves it in the sessions collection.
    Returns the token so the API can hand it to the browser."""

    # A long random string that nobody can guess.
    token = secrets.token_urlsafe(32)

    # Save the sign-in. created_at lets MongoDB delete it after 24 hours.
    get_sessions_collection().insert_one({
        "token": token,
        "user_id": str(user_id),
        "created_at": datetime.now(timezone.utc),
    })

    return token


# ---------------------------------------------------------------------------
# Sign-up checks
# ---------------------------------------------------------------------------

def check_sign_up_details(details):
    """Checks everything on the sign-up form except whether the username or
    email is already taken. Returns a list of problems (empty if all is OK)."""

    problems = []

    # Username: needed, and no "@" so sign-in can tell it apart from an email.
    username = details.username.strip()
    if not username:
        problems.append("Username is required.")
    elif not re.fullmatch(USERNAME_PATTERN, username):
        problems.append("Username can only use letters, numbers and _ (no spaces or symbols).")

    # Email: needed, and must look like an email (something@something.something).
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", details.email.strip()):
        problems.append("Please enter a valid email address.")

    # First and last name: both needed.
       # First and last name: both needed, and must follow NAME_PATTERN.
    name_rule = "can only use letters, spaces, hyphens (-) and apostrophes (')."
    first_name = details.first_name.strip()
    if not first_name:
        problems.append("First name is required.")
    elif not re.fullmatch(NAME_PATTERN, first_name):
        problems.append(f"First name {name_rule}")
    last_name = details.last_name.strip()
    if not last_name:
        problems.append("Last name is required.")
    elif not re.fullmatch(NAME_PATTERN, last_name):
        problems.append(f"Last name {name_rule}")

    # Password: must meet the rules from check_password_rules().
    problems.extend(check_password_rules(details.password))

    # Birthday: optional, but month and day must come together and be a real date.
    month = details.birth_month
    day = details.birth_day
    if (month is None) != (day is None):
        problems.append("Please give both birth month and day, or leave both empty.")
    elif month is not None:
        if not 1 <= month <= 12:
            problems.append("Birth month must be between 1 and 12.")
        else:
            # 2024 is a leap year, so February 29 counts as a real birthday.
            days_in_month = calendar.monthrange(2024, month)[1]
            if not 1 <= day <= days_in_month:
                problems.append(f"Birth day must be between 1 and {days_in_month} for that month.")

    return problems


# ---------------------------------------------------------------------------

def get_current_user(authorization):
    """Finds the signed-in user from the Authorization header the browser sends,
    which looks like "Bearer <token>". Returns the user document, or None if the
    token is missing, wrong, or has expired. Step 3 (/predict) will reuse this."""

    # No header means nobody is signed in.
    if not authorization or not authorization.startswith("Bearer "):
        return None

    # Take the token part after "Bearer ".
    token = authorization[len("Bearer "):].strip()

    # Look up the sign-in. Expired ones are deleted by MongoDB after 24 hours.
    session = get_sessions_collection().find_one({"token": token})
    if session is None:
        return None

    # Look up the user the sign-in belongs to.
    return get_users_collection().find_one({"_id": ObjectId(session["user_id"])})


# ---------------------------------------------------------------------------
# More endpoints
# ---------------------------------------------------------------------------

@account_router.post("/signin")
def sign_in(details: SignInRequest):
    """Signs a user in with their username or email and password.
    Returns a new login token plus the username and first name."""

    users = get_users_collection()
    login = details.login.strip()

    # If what was typed has an "@" it is an email (saved in lowercase),
    # otherwise it is a username.
    if "@" in login:
        user = users.find_one({"email": login.lower()})
    else:
        user = users.find_one({"username": login})

    # Same message for a wrong name and a wrong password,
    # so nobody can use it to find out which accounts exist.
    if user is None or not check_password(details.password, user["password_hash"], user["salt"]):
        raise HTTPException(status_code=401, detail=["Wrong username/email or password."])

    # Make a new sign-in and hand the token to the browser.
    token = create_session(user["_id"])

    return {"token": token, "username": user["username"], "first_name": user["first_name"]}


@account_router.get("/me")
def who_am_i(authorization: Optional[str] = Header(None)):
    """Tells the dashboard who is signed in. The dashboard calls this when a page
    loads. Returns the user's details (never the password hash or salt)."""

    user = get_current_user(authorization)

    # Token missing, wrong, or expired.
    if user is None:
        raise HTTPException(status_code=401, detail=["Not signed in."])

    return {
        "user_id": str(user["_id"]),
        "username": user["username"],
        "email": user["email"],
        "first_name": user["first_name"],
        "last_name": user["last_name"],
        "birth_month": user.get("birth_month"),
        "birth_day": user.get("birth_day"),
    }


@account_router.post("/signout")
def sign_out(authorization: Optional[str] = Header(None)):
    """Signs the user out by deleting that one sign-in from the sessions collection.
    The account itself is not touched."""

    # Delete the sign-in that matches the token, if there is one.
    if authorization and authorization.startswith("Bearer "):
        token = authorization[len("Bearer "):].strip()
        get_sessions_collection().delete_one({"token": token})

    return {"signed_out": True}

# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@account_router.post("/signup")
def sign_up(details: SignUpRequest):
    """Makes a new account and signs the user in right away.
    Returns a login token plus the username and first name."""

    users = get_users_collection()

    # Clean up the typed values: trim spaces, and save emails in lowercase.
    username = details.username.strip()
    email = details.email.strip().lower()

    # Check the form. If anything is wrong, send back every problem at once.
    problems = check_sign_up_details(details)
    if problems:
        raise HTTPException(status_code=400, detail=problems)

    # First uniqueness check: look for the username or email before saving.
    if users.find_one({"username": username}):
        raise HTTPException(status_code=409, detail=["That username is already taken."])
    if users.find_one({"email": email}):
        raise HTTPException(status_code=409, detail=["That email already has an account."])

    # Scramble the password. Only the hash and salt are saved, never the password.
    password_hash, salt = hash_password(details.password)

    # Build the new user document.
    new_user = {
        "username": username,
        "email": email,
        "first_name": details.first_name.strip(),
        "last_name": details.last_name.strip(),
        "birth_month": details.birth_month,
        "birth_day": details.birth_day,
        "password_hash": password_hash,
        "salt": salt,
        "created_at": datetime.now(timezone.utc),
    }

    # Save it. The unique rules in MongoDB are the backstop if two people
    # sign up with the same username or email at the same moment.
    try:
        result = users.insert_one(new_user)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail=["That username or email is already taken."])

    # Sign the new user in right away.
    token = create_session(result.inserted_id)

    return {"token": token, "username": username, "first_name": new_user["first_name"]}