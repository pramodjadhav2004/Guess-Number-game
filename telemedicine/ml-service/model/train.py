import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error, r2_score
import joblib
import random
import os


def generate_training_data(n_samples=5000):
    np.random.seed(42)
    random.seed(42)

    data = []
    for _ in range(n_samples):
        age = random.randint(18, 90)
        emergency_level = random.randint(1, 5)
        previous_visits = random.randint(0, 20)
        visit_type = random.choice([0, 1])

        base_durations = {1: 10, 2: 12, 3: 15, 4: 20, 5: 30}
        base_duration = base_durations[emergency_level]
        age_factor = 1 + (age - 40) * 0.01 if age > 40 else 1.0
        followup_factor = 0.8 if visit_type == 1 else 1.0
        visit_factor = 1 + previous_visits * 0.05
        noise = np.random.normal(0, 2)
        duration = base_duration * age_factor * followup_factor * visit_factor + noise
        duration = max(5, min(60, duration))

        data.append({
            'age': age,
            'emergency_level': emergency_level,
            'previous_visits': previous_visits,
            'visit_type': visit_type,
            'consultation_duration': duration
        })

    return pd.DataFrame(data)


def train_model():
    df = generate_training_data()

    X = df[['age', 'emergency_level', 'previous_visits', 'visit_type']]
    y = df['consultation_duration']

    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    model = RandomForestRegressor(
        n_estimators=100,
        max_depth=10,
        min_samples_split=5,
        random_state=42
    )
    model.fit(X_train, y_train)

    y_pred = model.predict(X_test)
    mae = mean_absolute_error(y_test, y_pred)
    r2 = r2_score(y_test, y_pred)
    print(f"Model trained - MAE: {mae:.2f} minutes, R2: {r2:.3f}")

    return model


if __name__ == '__main__':
    os.makedirs('model', exist_ok=True)
    model = train_model()
    joblib.dump(model, 'model/consultation_model.pkl')
    print("Model saved to model/consultation_model.pkl")
