from flask import Flask, request, jsonify
from flask_cors import CORS
import joblib
import os

from model.train import train_model
from utils.preprocessor import validate_and_preprocess, build_feature_array

app = Flask(__name__)
CORS(app)

MODEL_PATH = 'model/consultation_model.pkl'
model = None


def load_model():
    global model
    if os.path.exists(MODEL_PATH):
        model = joblib.load(MODEL_PATH)
        print(f"Model loaded from {MODEL_PATH}")
    else:
        print("No saved model found — training a new one...")
        os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)
        model = train_model()
        joblib.dump(model, MODEL_PATH)
        print(f"Model saved to {MODEL_PATH}")


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.route('/health', methods=['GET'])
def health():
    return jsonify({'status': 'healthy', 'model_loaded': model is not None})


@app.route('/predict', methods=['POST'])
def predict():
    if model is None:
        return jsonify({'error': 'Model not loaded'}), 503

    raw = request.get_json(silent=True) or {}

    try:
        features = validate_and_preprocess(raw)
    except ValueError as exc:
        return jsonify({'error': str(exc)}), 400

    feature_array = build_feature_array(features)
    predicted_duration = float(model.predict(feature_array)[0])
    predicted_duration = max(5, min(60, round(predicted_duration)))

    return jsonify({
        'predictedDuration': predicted_duration,
        'confidence': 0.85,
        'features': {
            'age': features['age'],
            'emergencyLevel': features['emergency_level'],
            'previousVisits': features['previous_visits'],
            'visitType': 'follow-up' if features['visit_type'] == 1 else 'checkup',
        }
    })


@app.route('/train', methods=['POST'])
def retrain():
    global model
    model = train_model()
    os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)
    joblib.dump(model, MODEL_PATH)
    return jsonify({'status': 'Model retrained successfully'})


@app.route('/model-info', methods=['GET'])
def model_info():
    if model is None:
        return jsonify({'error': 'Model not loaded'}), 503

    info = {
        'type': 'RandomForestRegressor',
        'features': ['age', 'emergency_level', 'previous_visits', 'visit_type'],
        'target': 'consultation_duration_minutes',
        'n_estimators': 100,
        'status': 'trained',
    }

    # Enrich with live model attributes when available
    if hasattr(model, 'n_estimators'):
        info['n_estimators'] = model.n_estimators
    if hasattr(model, 'max_depth'):
        info['max_depth'] = model.max_depth

    return jsonify(info)


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == '__main__':
    load_model()
    app.run(host='0.0.0.0', port=5001, debug=False)
