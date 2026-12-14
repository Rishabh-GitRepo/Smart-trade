from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    service_name: str = "tih-python-worker"
    python_worker_host: str = "127.0.0.1"
    python_worker_port: int = 8090
    internal_worker_token: str = ""

    postgres_host: str = "127.0.0.1"
    postgres_port: int = 5432
    postgres_db: str = "tih_db"
    postgres_user: str = "tih_app"
    postgres_password: str = ""

    redis_host: str = "127.0.0.1"
    redis_port: int = 6379
    redis_password: str = ""

    binance_fapi_base_url: str = "https://fapi.binance.com"
    binance_max_weight_per_minute: int = 1200

    model_config = SettingsConfigDict(
        env_file="../.env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def postgres_dsn(self) -> str:
        return (
            f"host={self.postgres_host} port={self.postgres_port} "
            f"dbname={self.postgres_db} user={self.postgres_user} "
            f"password={self.postgres_password} connect_timeout=3"
        )


settings = Settings()
