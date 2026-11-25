# AI & Machine Learning Methodology
## Agentic AI Community Complaint Management System

This document explains the mathematical foundations, machine learning pipelines, and heuristic inference rules utilized in the system.

---

## 1. Bilingual Text Categorization (Scikit-Learn)

### A. Preprocessing Pipeline
Municipal complaints in Karnataka often contain a combination of English and Kannada (ಕನ್ನಡ) script:
- Normalization retains Unicode block `\u0C80-\u0CFF` (Kannada alphabet) alongside standard alphanumeric characters.
- Removal of punctuation and excessive whitespace while preserving word boundaries.

### B. Feature Extraction: Sublinear TF-IDF
We utilize an n-gram TF-IDF vectorizer ($1 \le n \le 3$) with sublinear term-frequency scaling:
$$\text{TF-IDF}(t, d) = (1 + \log(\text{tf}(t, d))) \cdot \log\left(\frac{1 + N}{1 + \text{df}(t)}\right)$$

### C. Logistic Regression Classifier with Hybrid Domain Boost
A Multinomial Logistic Regression model is trained on the vectorized representations. For civic precision, a hybrid keyword activation score boosts confidence when unambiguous domain terms are present (e.g., *pothole, live wire, ಕಸ, ಚರಂಡಿ*).

---

## 2. Priority Assessment & SLA Matrix

Priority is calculated dynamically using safety keywords, infrastructure risk, community upvotes, and aging:

$$\text{Priority Score} = S_{\text{safety}} + S_{\text{category}} + S_{\text{upvotes}} + S_{\text{age}}$$

| Score Range | Priority | SLA Resolution Target | Escalation Action |
| :--- | :--- | :--- | :--- |
| $\ge 60$ | **Urgent** | **6 Hours** | Immediate dispatch to field specialist |
| $40 - 59$ | **High** | **24 Hours** | Allocated to department daily queue |
| $25 - 39$ | **Medium** | **48 Hours** | Scheduled maintenance queue |
| $< 25$ | **Low** | **72 Hours** | Routine civic upkeep |

---

## 3. Geospatial & Textual Duplicate Detection

To prevent duplicate work orders, the system evaluates both distance and textual overlap between a incoming report and existing open complaints in the database.

### A. Geospatial Proximity (Haversine Formula)
$$d = 2R \cdot \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos\phi_1 \cos\phi_2 \sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$
where $R = 6,371,000\text{ meters}$.

### B. Proximity Factor
$$P(d) = \max\left(0, 1 - \frac{d}{d_{\text{max}}}\right), \quad d_{\text{max}} = 300\text{ m}$$

### C. Text Similarity (Jaccard Similarity)
$$J(T_1, T_2) = \frac{|T_1 \cap T_2|}{|T_1 \cup T_2|}$$

### D. Composite Duplicate Confidence
$$\text{Confidence}_{\text{dup}} = 0.50 \cdot P(d) + 0.35 \cdot J(T_1, T_2) + 0.15 \cdot \mathbb{I}(\text{same\_category})$$

If $\text{Confidence}_{\text{dup}} \ge 0.45$, the citizen is presented with an anti-duplicate alert giving them the option to upvote the existing grievance instead of submitting a duplicate.

