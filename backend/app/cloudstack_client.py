import base64
import hashlib
import hmac
from datetime import datetime, timezone


def cloudstack_date(value: str) -> str:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
from typing import Any
from urllib.parse import quote

import requests

from .config import get_settings


class CloudStackClient:
    """Small CloudStack API client for the local usage PoC."""

    def __init__(self) -> None:
        settings = get_settings()
        self.api_url = settings.cloudstack_api_url
        self.api_key = settings.cloudstack_api_key
        self.secret_key = settings.cloudstack_secret_key
        self.usage_start_date = settings.usage_start_date

    def _request(self, command: str, **parameters: Any) -> dict[str, Any]:
        params = {
            "apikey": self.api_key,
            "command": command,
            "response": "json",
            **parameters,
        }
        encoded = "&".join(
            f"{quote(str(key), safe='')}={quote(str(value), safe='')}"
            for key, value in sorted(params.items(), key=lambda item: item[0].lower())
        )
        canonical = encoded.lower()
        signature = base64.b64encode(
            hmac.new(
                self.secret_key.encode(),
                canonical.encode(),
                hashlib.sha1,
            ).digest()
        ).decode()

        try:
            query = f"{encoded}&signature={quote(signature, safe='')}"
            response = requests.get(
                f"{self.api_url}?{query}",
                timeout=30,
            )
            response.raise_for_status()
        except requests.RequestException as exc:
            status = exc.response.status_code if exc.response is not None else "network"
            detail = exc.response.text[:300] if exc.response is not None else str(exc)
            raise RuntimeError(f"CloudStack API request failed ({status}): {detail}") from exc
        return response.json()

    def list_vms(self, **filters: Any) -> dict[str, Any]:
        filters.setdefault("details", "all")
        return self._request("listVirtualMachines", **filters)

    def list_domains(self) -> dict[str, Any]:
        return self._request("listDomains")

    def list_volumes(self, **filters: Any) -> dict[str, Any]:
        return self._request("listVolumes", **filters)

    def list_usage_records(self, **filters: Any) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        filters.setdefault("startdate", self.usage_start_date)
        filters.setdefault("enddate", now.strftime("%Y-%m-%d %H:%M:%S"))
        return self._request("listUsageRecords", **filters)

    def get_summary(self) -> dict[str, Any]:
        return {
            "vms": self.list_vms(),
            "domains": self.list_domains(),
        }

    def get_domain_details(self, domain_id: str, startdate: str | None = None, enddate: str | None = None) -> dict[str, Any]:
        usage_filters = {"domainid": domain_id}
        if startdate and enddate and cloudstack_date(startdate) >= cloudstack_date(enddate):
            raise ValueError("Start date must be before end date")
        # CloudStack usage records are daily buckets. Include any bucket that
        # overlaps the selected range instead of excluding today's 00:00 bucket
        # when the picker starts later in the day.
        if startdate:
            usage_filters["startdate"] = f"{cloudstack_date(startdate)[:10]} 00:00:00"
        if enddate:
            usage_filters["enddate"] = f"{cloudstack_date(enddate)[:10]} 23:59:59"
        return {
            "vms": self.list_vms(domainid=domain_id),
            "volumes": self.list_volumes(domainid=domain_id),
            "usage": self.list_usage_records(**usage_filters),
        }

    def get_vm_details(self, vm_id: str) -> dict[str, Any]:
        return {
            "vm": self.list_vms(id=vm_id),
            "volumes": self.list_volumes(virtualmachineid=vm_id),
            "usage": self.list_usage_records(virtualmachineid=vm_id),
        }
