"""
Configuration module for the Disability Claims Processing system.

Loads environment variables and provides centralized access to configuration
values and shared resources like the LLM instance. To swap LLM providers,
only this file needs to change.
"""

import os
from pathlib import Path
from dotenv import load_dotenv
from langchain_google_genai import ChatGoogleGenerativeAI

# Load .env from project root (one level above backend/)
_env_path = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=_env_path, override=True)

# ---------------------------------------------------------------------------
# Core configuration
# ---------------------------------------------------------------------------

GOOGLE_API_KEY: str = os.getenv("GOOGLE_API_KEY", "")
LLM_MODEL: str = os.getenv("LLM_MODEL", "gemini-2.0-flash")
DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./claims.db")
UPLOAD_DIR: str = os.getenv("UPLOAD_DIR", "./uploads")

# ---------------------------------------------------------------------------
# LLM factory
# ---------------------------------------------------------------------------

_llm_instance: ChatGoogleGenerativeAI | None = None


def get_llm() -> ChatGoogleGenerativeAI:
    """Return a singleton ChatGoogleGenerativeAI instance.

    To swap to a different LLM provider (e.g. OpenAI, Anthropic), replace the
    class instantiation below and update the import.  The rest of the codebase
    calls ``get_llm()`` and expects a LangChain chat-model interface.
    """
    global _llm_instance
    if _llm_instance is None:
        if not GOOGLE_API_KEY:
            raise RuntimeError(
                "GOOGLE_API_KEY is not set. "
                "Please add it to the .env file in the project root."
            )
        _llm_instance = ChatGoogleGenerativeAI(
            model=LLM_MODEL,
            google_api_key=GOOGLE_API_KEY,
            temperature=0.1,
        )
    return _llm_instance
