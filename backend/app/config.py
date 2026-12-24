import os
from dataclasses import dataclass

from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class Settings:
    cloudstack_api_url: str
    cloudstack_api_key: str
    cloudstack_secret_key: str
    usage_start_date: str


def get_settings() -> Settings:
    return Settings(
        cloudstack_api_url=os.getenv(
            "CLOUDSTACK_API_URL",
            "https://console.zelect.tech/client/api",
        ),
        cloudstack_api_key=os.getenv("CLOUDSTACK_API_KEY", ""),
        cloudstack_secret_key=os.getenv("CLOUDSTACK_SECRET_KEY", ""),
        usage_start_date=os.getenv("CLOUDSTACK_USAGE_START_DATE", "1970-01-01 00:00:00"),
    )
