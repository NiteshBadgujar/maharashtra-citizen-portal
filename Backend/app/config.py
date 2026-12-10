import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "")
if not DATABASE_URL:
    raise RuntimeError("Set DATABASE_URL to a PostgreSQL connection string")
if not DATABASE_URL.startswith("postgresql"):
    raise RuntimeError("SQLite is no longer supported; configure PostgreSQL in DATABASE_URL")
SECRET_KEY = os.getenv("SECRET_KEY", "")
if len(SECRET_KEY) < 32 or SECRET_KEY.startswith(("change-this", "replace-with")):
    raise RuntimeError("Set a strong SECRET_KEY environment variable")

DEV_MODE = os.getenv("DEV_MODE", "false").lower() == "true"
APP_ENV = os.getenv("APP_ENV", "development").lower()
OTP_EXPIRY_MINUTES = int(os.getenv("OTP_EXPIRY_MINUTES", "5"))
JWT_VERIFY_EXPIRE_MINUTES = int(os.getenv("JWT_VERIFY_EXPIRE_MINUTES", "10"))
JWT_SESSION_EXPIRE_HOURS = int(os.getenv("JWT_SESSION_EXPIRE_HOURS", "24"))
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true" if APP_ENV == "production" else "false").lower() == "true"
BASE_DIR = Path(__file__).resolve().parent.parent

