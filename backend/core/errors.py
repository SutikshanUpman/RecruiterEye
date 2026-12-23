class ReviewError(Exception):
    """Expected error jiska message user ko safely dikhaya ja sakta hai."""

    def __init__(self, message: str, status_code: int = 502):
        # status_code decide karta hai API client ko kaunsa HTTP code milega.
        super().__init__(message)
        self.status_code = status_code
