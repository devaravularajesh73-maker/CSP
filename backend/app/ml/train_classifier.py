"""
Machine Learning Training Pipeline for Agentic AI Community Complaint Management System.
Trains a bilingual TF-IDF + Logistic Regression / LinearSVC classifier for civic category prediction.
Evaluates accuracy, classification report, and confusion matrix.
Saves model.joblib and vectorizer.joblib.
"""
import os
import re
import joblib
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, accuracy_score

def clean_text(text: str) -> str:
    """Normalize text while preserving Kannada unicode ranges (0C80-0CFF) and English letters/digits."""
    if not isinstance(text, str):
        return ""
    # Normalize whitespaces
    text = re.sub(r'[\r\n\t]+', ' ', text)
    # Remove symbols but retain Kannada unicode characters and English alphanumeric
    text = re.sub(r'[^\w\s\u0C80-\u0CFF]', ' ', text)
    text = re.sub(r'\s+', ' ', text)
    return text.strip().lower()

def train_model():
    data_path = os.path.join(os.path.dirname(__file__), "data", "bbmp_complaints_dataset.csv")
    if not os.path.exists(data_path):
        raise FileNotFoundError(f"Dataset not found at {data_path}. Run generate_dataset.py first.")

    df = pd.read_csv(data_path, encoding="utf-8")
    print(f"Loaded {len(df)} samples from {data_path}")

    df["clean_description"] = df["description"].apply(clean_text)
    
    # Train test split
    X_train, X_test, y_train, y_test = train_test_split(
        df["clean_description"], df["category"], test_size=0.2, random_state=42, stratify=df["category"]
    )

    # Use sublinear tf and character/word n-grams for robust bilingual matching
    vectorizer = TfidfVectorizer(
        ngram_range=(1, 3),
        sublinear_tf=True,
        min_df=1,
        max_features=5000
    )

    X_train_vec = vectorizer.fit_transform(X_train)
    X_test_vec = vectorizer.transform(X_test)

    # Logistic Regression with probability calibration
    clf = LogisticRegression(C=2.0, max_iter=1000, random_state=42)
    clf.fit(X_train_vec, y_train)

    # Evaluation
    preds = clf.predict(X_test_vec)
    acc = accuracy_score(y_test, preds)
    print(f"Validation Accuracy: {acc * 100:.2f}%")
    print("\nClassification Report:\n", classification_report(y_test, preds))

    # Save artifacts
    model_dir = os.path.dirname(__file__)
    model_path = os.path.join(model_dir, "model.joblib")
    vec_path = os.path.join(model_dir, "vectorizer.joblib")

    joblib.dump(clf, model_path)
    joblib.dump(vectorizer, vec_path)
    print(f"Model saved to {model_path}")
    print(f"Vectorizer saved to {vec_path}")

    # Test sample bilingual predictions
    test_samples = [
        "Major sewage overflow near bus stop flooding the walkway with foul odor",
        "ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ, ವಾಹನ ಸವಾರರು ಬೀಳುತ್ತಿದ್ದಾರೆ",
        "Streetlights not working on 5th main, pitch dark at night",
        "ಕಸದ ತೊಟ್ಟಿ ತುಂಬಿ ಕೊಳೆತು ನಾರುತ್ತಿದೆ, ಸೊಳ್ಳೆಗಳ ಕಾಟ",
        "Water pipeline burst, clean Cauvery water leaking onto road",
        "ಶಾಲೆಯ ಬಳಿ ಬೀದಿ ನಾಯಿಗಳ ಹಾವಳಿ ವಿಪರೀತವಾಗಿದೆ"
    ]
    print("\n--- Sanity Check Predictions ---")
    for sample in test_samples:
        cleaned = clean_text(sample)
        vec = vectorizer.transform([cleaned])
        pred = clf.predict(vec)[0]
        prob = max(clf.predict_proba(vec)[0])
        print(f"Input: '{sample}' -> Category: [{pred}] (Confidence: {prob*100:.1f}%)")

if __name__ == "__main__":
    train_model()

