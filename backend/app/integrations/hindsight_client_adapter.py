"""Real Hindsight persistent memory integration using the official hindsight-client SDK."""

from __future__ import annotations

from typing import Any

from hindsight_client import Hindsight

from app.config import Settings, get_settings
from app.integrations.exceptions import (
    IntegrationNotConfiguredError,
    IntegrationRequestError,
)
from app.schemas import IntegrationStatusItem


class HindsightIntegration:
    """Adapter around hindsight_client.Hindsight async methods."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    def _build_client(self) -> Hindsight:
        if not self.settings.is_hindsight_configured:
            raise IntegrationNotConfiguredError(
                "HINDSIGHT_BASE_URL is not configured. Set HINDSIGHT_BASE_URL (and HINDSIGHT_API_KEY if required) in backend/.env."
            )
        api_key = self.settings.hindsight_api_key.strip() or None
        return Hindsight(
            base_url=self.settings.hindsight_base_url.strip().rstrip("/"),
            api_key=api_key,
            timeout=float(self.settings.hindsight_timeout_seconds),
        )

    def resolve_bank_id(self, bank_id: str | None = None) -> str:
        return (bank_id or self.settings.hindsight_bank_id).strip() or "nexus-incidents"

    async def check_status(self, verify_live: bool = False) -> IntegrationStatusItem:
        if not self.settings.is_hindsight_configured:
            return IntegrationStatusItem(
                name="Hindsight Memory",
                configured=False,
                connected=False,
                status="unconfigured",
                detail="HINDSIGHT_BASE_URL is not set in backend/.env.",
                model_or_endpoint=f"bank:{self.resolve_bank_id()}",
            )

        endpoint_label = f"{self.settings.hindsight_base_url.strip()} (bank: {self.resolve_bank_id()})"
        if not verify_live:
            return IntegrationStatusItem(
                name="Hindsight Memory",
                configured=True,
                connected=True,
                status="connected",
                detail="Hindsight endpoint configured. Ready for retain/recall/reflect.",
                model_or_endpoint=endpoint_label,
            )

        client = self._build_client()
        try:
            version = await client.aget_version()
            version_str = getattr(version, "api_version", None) or getattr(version, "version", None) or str(version)
            return IntegrationStatusItem(
                name="Hindsight Memory",
                configured=True,
                connected=True,
                status="connected",
                detail=f"Connected to Hindsight API ({version_str}).",
                model_or_endpoint=endpoint_label,
            )
        except Exception as exc:
            return IntegrationStatusItem(
                name="Hindsight Memory",
                configured=True,
                connected=False,
                status="error",
                detail=f"Hindsight health check failed: {exc}",
                model_or_endpoint=endpoint_label,
            )
        finally:
            await client.aclose()

    async def retain(
        self,
        content: str,
        *,
        bank_id: str | None = None,
        context: str | None = None,
        document_id: str | None = None,
        metadata: dict[str, str] | None = None,
        tags: list[str] | None = None,
    ) -> dict[str, Any]:
        target_bank = self.resolve_bank_id(bank_id)
        client = self._build_client()
        try:
            response = await client.aretain(
                bank_id=target_bank,
                content=content,
                context=context,
                document_id=document_id,
                metadata=metadata,
                tags=tags,
            )
            return {
                "success": bool(getattr(response, "success", True)),
                "bank_id": getattr(response, "bank_id", target_bank),
                "items_count": getattr(response, "items_count", 1),
                "operation_id": getattr(response, "operation_id", None),
            }
        except Exception as exc:
            raise IntegrationRequestError(f"Hindsight retain failed: {exc}") from exc
        finally:
            await client.aclose()

    async def recall(
        self,
        query: str,
        *,
        bank_id: str | None = None,
        limit: int = 6,
    ) -> list[dict[str, Any]]:
        target_bank = self.resolve_bank_id(bank_id)
        client = self._build_client()
        try:
            response = await client.arecall(
                bank_id=target_bank,
                query=query,
                budget="mid",
            )
            raw_results = getattr(response, "results", None) or []
            items: list[dict[str, Any]] = []
            for item in raw_results[:limit]:
                items.append(
                    {
                        "id": getattr(item, "id", None),
                        "text": getattr(item, "text", ""),
                        "type": getattr(item, "type", "memory"),
                        "context": getattr(item, "context", None),
                        "document_id": getattr(item, "document_id", None),
                        "tags": getattr(item, "tags", None) or [],
                        "scores": getattr(item, "scores", None),
                        "mentioned_at": str(getattr(item, "mentioned_at", "")) if getattr(item, "mentioned_at", None) else None,
                    }
                )
            return items
        except Exception as exc:
            raise IntegrationRequestError(f"Hindsight recall failed: {exc}") from exc
        finally:
            await client.aclose()

    async def reflect(
        self,
        query: str,
        *,
        bank_id: str | None = None,
        context: str | None = None,
    ) -> dict[str, Any]:
        target_bank = self.resolve_bank_id(bank_id)
        client = self._build_client()
        try:
            response = await client.areflect(
                bank_id=target_bank,
                query=query,
                budget="low",
                context=context,
            )
            return {
                "bank_id": target_bank,
                "text": getattr(response, "text", "") or "",
                "based_on": getattr(response, "based_on", None),
                "usage": getattr(response, "usage", None),
            }
        except Exception as exc:
            raise IntegrationRequestError(f"Hindsight reflect failed: {exc}") from exc
        finally:
            await client.aclose()

    async def list_memories(
        self,
        *,
        bank_id: str | None = None,
        limit: int = 25,
    ) -> dict[str, Any]:
        target_bank = self.resolve_bank_id(bank_id)
        client = self._build_client()
        try:
            response = await client.alist_memories(bank_id=target_bank, limit=limit)
            raw_items = getattr(response, "items", None) or []
            items = [
                {
                    "id": getattr(item, "id", None),
                    "text": getattr(item, "text", str(item)),
                    "type": getattr(item, "type", None),
                    "context": getattr(item, "context", None),
                    "created_at": str(getattr(item, "created_at", "")) if getattr(item, "created_at", None) else None,
                }
                for item in raw_items
            ]
            return {
                "bank_id": target_bank,
                "total": getattr(response, "total", len(items)),
                "items": items,
            }
        except Exception as exc:
            raise IntegrationRequestError(f"Hindsight list_memories failed: {exc}") from exc
        finally:
            await client.aclose()
