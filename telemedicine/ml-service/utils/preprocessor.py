"""
Feature validation and preprocessing utilities for the
Telemedicine Queue Optimization ML service.
"""

FEATURE_CONSTRAINTS = {
    'age': {'min': 0, 'max': 120, 'type': int},
    'emergency_level': {'min': 1, 'max': 5, 'type': int},
    'previous_visits': {'min': 0, 'max': 100, 'type': int},
    'visit_type': {'allowed': {0, 1}, 'type': int},
}

VALID_VISIT_TYPE_STRINGS = {'follow-up', 'followup', 'checkup', 'check-up', 'new'}


def validate_and_preprocess(raw: dict) -> dict:
    """
    Validate and coerce raw request payload into clean feature values.

    Parameters
    ----------
    raw : dict
        Incoming JSON body from the /predict endpoint.

    Returns
    -------
    dict with keys: age, emergency_level, previous_visits, visit_type (int 0/1)

    Raises
    ------
    ValueError if any field fails validation.
    """
    errors = []

    # --- age ---
    try:
        age = int(raw.get('age', 35))
    except (TypeError, ValueError):
        age = 35
        errors.append("'age' must be an integer; defaulting to 35.")
    age = _clamp(age, 0, 120, 'age', errors)

    # --- emergency_level ---
    try:
        emergency_level = int(raw.get('emergencyLevel', 2))
    except (TypeError, ValueError):
        emergency_level = 2
        errors.append("'emergencyLevel' must be an integer 1-5; defaulting to 2.")
    emergency_level = _clamp(emergency_level, 1, 5, 'emergencyLevel', errors)

    # --- previous_visits ---
    try:
        previous_visits = int(raw.get('previousVisits', 0))
    except (TypeError, ValueError):
        previous_visits = 0
        errors.append("'previousVisits' must be a non-negative integer; defaulting to 0.")
    previous_visits = _clamp(previous_visits, 0, 100, 'previousVisits', errors)

    # --- visit_type ---
    visit_type_raw = raw.get('visitType', 'checkup')
    visit_type = _parse_visit_type(visit_type_raw, errors)

    if errors:
        raise ValueError('; '.join(errors))

    return {
        'age': age,
        'emergency_level': emergency_level,
        'previous_visits': previous_visits,
        'visit_type': visit_type,
    }


def build_feature_array(features: dict):
    """
    Convert a validated feature dict into a pandas DataFrame suitable for
    scikit-learn prediction (preserves feature names to avoid warnings).

    Parameters
    ----------
    features : dict
        Output of validate_and_preprocess().

    Returns
    -------
    pandas.DataFrame of shape (1, 4).
    """
    import pandas as pd
    return pd.DataFrame([{
        'age': features['age'],
        'emergency_level': features['emergency_level'],
        'previous_visits': features['previous_visits'],
        'visit_type': features['visit_type'],
    }])


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _clamp(value: int, lo: int, hi: int, field: str, errors: list) -> int:
    if value < lo or value > hi:
        clamped = max(lo, min(hi, value))
        # Clamping is a warning, not a fatal error — do not append to errors.
        print(
            f"[preprocessor] Warning: '{field}' value {value} is out of range "
            f"[{lo}, {hi}]; clamped to {clamped}."
        )
        return clamped
    return value


def _parse_visit_type(raw, errors: list) -> int:
    """Return 1 for follow-up, 0 for checkup/new."""
    if isinstance(raw, int):
        if raw not in (0, 1):
            errors.append("'visitType' integer must be 0 or 1; defaulting to 0.")
            return 0
        return raw
    if isinstance(raw, str):
        normalized = raw.strip().lower().replace('_', '-')
        if normalized in ('follow-up', 'followup'):
            return 1
        if normalized in ('checkup', 'check-up', 'new', ''):
            return 0
        errors.append(
            f"Unrecognized visitType '{raw}'; expected 'follow-up' or 'checkup'. Defaulting to 0."
        )
        return 0
    errors.append(f"'visitType' has unexpected type {type(raw).__name__}; defaulting to 0.")
    return 0
