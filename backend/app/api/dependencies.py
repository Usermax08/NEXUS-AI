"""FastAPI dependency providers."""

from functools import lru_cache

from app.config import get_settings
from app.integrations.groq_client import GroqIntegration
from app.integrations.hindsight_client_adapter import HindsightIntegration
from app.services.ai_memory_service import AIMemoryService
from app.services.incident_service import IncidentService


@lru_cache
def get_incident_service() -> IncidentService:
    return IncidentService()


@lru_cache
def get_groq_integration() -> GroqIntegration:
    return GroqIntegration(get_settings())


@lru_cache
def get_hindsight_integration() -> HindsightIntegration:
    return HindsightIntegration(get_settings())


@lru_cache
def get_ai_memory_service() -> AIMemoryService:
    return AIMemoryService(
        incident_service=get_incident_service(),
        groq=get_groq_integration(),
        hindsight=get_hindsight_integration(),
    )
