from app.auth import hash_password, verify_password, issue_token, verify_token


def test_scrypt_password_hash_round_trip():
    stored = hash_password("correct horse battery staple")
    assert stored.startswith("scrypt$")
    assert verify_password("correct horse battery staple", stored)
    assert not verify_password("incorrect password", stored)


def test_signed_session_token_round_trip_and_tamper_rejection():
    token = issue_token("account-123", "person@example.com", days=1)
    claims = verify_token(token)
    assert claims["sub"] == "account-123"
    assert claims["email"] == "person@example.com"
    assert verify_token(token + "x") is None
