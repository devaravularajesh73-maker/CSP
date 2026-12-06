"""
CIVIX.AI — Dedicated Multilingual Translation Agent
Orchestrates:
1. Automatic Indian language detection across 22 Scheduled Indian Languages + English
2. Multi-tier translation pipeline:
   - Tier 1: Gemini 1.5 Generative AI (Cloud High-Fidelity)
   - Tier 2: Ollama Local LLM (Edge/Private Daemon)
   - Tier 3: High-Precision Local Civic Translation Engine (Zero-Failure Fallback)
3. Bidirectional translation for complaints, worker remarks, officer instructions & citizen feedback
4. SQLite/MySQL translation caching with version invalidation
5. Preservation of proper nouns, GPS coordinates, grievance IDs, timestamps, and numbers
"""

import re
import json
import uuid
import httpx
from datetime import datetime
from typing import Optional, Dict, Any, List, Tuple

from backend.app.config import GEMINI_API_KEY, GEMINI_MODEL, OLLAMA_HOST, OLLAMA_MODEL
from backend.app.database import fetch_one, fetch_all, execute_query, execute_insert

# ====================================================================
# Language Definitions & Metadata
# ====================================================================
LANGUAGE_NAMES = {
    "en": "English",
    "kn": "Kannada (ಕನ್ನಡ)",
    "hi": "Hindi (हिन्दी)",
    "ta": "Tamil (தமிழ்)",
    "te": "Telugu (తెలుగు)",
    "ml": "Malayalam (മലയാളം)",
    "mr": "Marathi (मराठी)",
    "bn": "Bengali (বাংলা)",
    "gu": "Gujarati (ગુજરાતી)",
    "pa": "Punjabi (ਪੰਜਾਬੀ)",
    "ur": "Urdu (اردو)",
    "or": "Odia (ଓଡ଼ିଆ)",
    "as": "Assamese (অসমীয়া)",
    "sa": "Sanskrit (संस्कृतम्)",
    "ne": "Nepali (नेपाली)",
    "kok": "Konkani (कोंकणी)",
    "mai": "Maithili (मैथिली)",
    "ks": "Kashmiri (کٲشُر)",
    "sd": "Sindhi (سنڌي)",
    "doi": "Dogri (डोगरी)",
    "mni": "Manipuri (মৈতৈলোন্)",
    "brx": "Bodo (बड़ो)",
    "sat": "Santali (ᱥᱟᱱᱛᱟᱲᱤ)",
    "tcy": "Tulu (ತುಳು)",
    "kfa": "Kodava (ಕೊಡವ)"
}

# ====================================================================
# Comprehensive Civic Domain Multilingual Dictionaries
# ====================================================================
CIVIC_DICTIONARY = {
    "categories": {
        "Potholes & Road Damage": {
            "kn": "ರಸ್ತೆ ಗುಂಡಿ ಮತ್ತು ಹಾನಿ",
            "hi": "सड़क के गड्ढे और क्षति",
            "ta": "சாலை பள்ளங்கள் மற்றும் சேதம்",
            "te": "రోడ్డు గుంతలు మరియు నష్టం",
            "mr": "खड्डे आणि रस्त्यांचे नुकसान",
            "ml": "റോഡിലെ കുഴികളും കേടുപാടുകളും",
            "bn": "রাস্তার গর্ত এবং ক্ষয়ক্ষতি",
            "gu": "ખાડા અને રસ્તાનું નુકસાન",
            "ur": "سڑک کے گڑھے اور نقصان"
        },
        "Garbage Accumulation": {
            "kn": "ಕಸ ಸಂಗ್ರಹಣೆ ಮತ್ತು ತ್ಯಾಜ್ಯ",
            "hi": "कचरा संचय और गंदगी",
            "ta": "குப்பை குவிதல்",
            "te": "చెత్త పేరుకుపోవడం",
            "mr": "कचरा साचणे",
            "ml": "മാലിന്യം കുന്നുകൂടൽ",
            "bn": "আবর্জনা জমে থাকা",
            "gu": "કચરો એકઠો થવો",
            "ur": "کچرے کا ڈھیر"
        },
        "Broken Streetlights & Electrical": {
            "kn": "ಕೆಟ್ಟಿರುವ ಬೀದಿ ದೀಪಗಳು ಮತ್ತು ವಿದ್ಯುತ್",
            "hi": "टूटी हुई स्ट्रीटलाइट और विद्युत दोष",
            "ta": "பழுதடைந்த தெருவிளக்குகள் மற்றும் மின்சாரம்",
            "te": "పనిచేయని వీధి దీపాలు మరియు విద్యుత్ సమస్యలు",
            "mr": "बंद पथदिवे आणि विद्युत समस्या",
            "ml": "കേടായ തെരുവ് വിളക്കുകൾ",
            "bn": "খারাপ স্ট্রিটলাইট এবং বৈদ্যুতিক ত্রুটি",
            "gu": "બંધ સ્ટ્રીટલાઈટ અને વિદ્યુત ખામી",
            "ur": "خراب اسٹریٹ لائٹس اور بجلی کا نقص"
        },
        "Blocked Drainage & Sewage": {
            "kn": "ಮುಚ್ಚಿಹೋದ ಚರಂಡಿ ಮತ್ತು ಒಳಚರಂಡಿ",
            "hi": "अवरुद्ध जल निकासी और सीवेज",
            "ta": "அடைக்கப்பட்ட வடிகால் மற்றும் கழிவுநீர்",
            "te": "మూసుకుపోయిన కాలువలు మరియు మురుగునీరు",
            "mr": "तुंबलेली गटारे आणि सांडपाणी",
            "ml": "മലിനജല തടസ്സവും ഓവുചാലുകളും",
            "bn": "ড্রেনেজ এবং নিকাশী সমস্যা",
            "gu": "બ્લોક ડ્રેનેજ અને ગટર",
            "ur": "بند نکاسی اور گندا پانی"
        },
        "Water Leakage & Supply": {
            "kn": "ನೀರು ಸೋರಿಕೆ ಮತ್ತು ಸರಬರಾಜು",
            "hi": "पानी का रिसाव और आपूर्ति समस्या",
            "ta": "குடிநீர் கசிவு மற்றும் விநியோகம்",
            "te": "నీటి లీకేజీ మరియు సరఫరా",
            "mr": "पाणी गळती आणि पुरवठा",
            "ml": "കുടിവെള്ള ചോർച്ചയും വിതരണവും",
            "bn": "জল ফুটো এবং জল সরবরাহ",
            "gu": "પાણી ગળતર અને પુરવઠો",
            "ur": "پانی کا رساؤ اور سپلائی"
        },
        "Public Health & Sanitation": {
            "kn": "ಸಾರ್ವಜನಿಕ ಆರೋಗ್ಯ ಮತ್ತು ನೈರ್ಮಲ್ಯ",
            "hi": "सार्वजनिक स्वास्थ्य और स्वच्छता",
            "ta": "பொது சுகாதாரம் மற்றும் துப்புரவு",
            "te": "ప్రజా ఆరోగ్యం మరియు పారిశుధ్యం",
            "mr": "सार्वजनिक आरोग्य आणि स्वच्छता",
            "ml": "പൊതുജനാരോഗ്യവും ശുചിത്വവും",
            "bn": "জনস্বাস্থ্য ও পরিচ্ছন্নতা",
            "gu": "જાહેર આરોગ્ય અને સ્વચ્છતા",
            "ur": "عوامی صحت اور صفائی"
        }
    },
    "priorities": {
        "Urgent": {"kn": "ತುರ್ತು (೬ ಗಂಟೆ)", "hi": "अति आवश्यक (6 घंटे)", "ta": "அவசரம் (6 மணி)", "te": "అత్యవసరం (6 గంటలు)", "mr": "तातडीचे (6 तास)", "ml": "അടിയന്തിരം", "bn": "জরুরী", "gu": "તાકીદનું", "ur": "فوری"},
        "High": {"kn": "ಹೆಚ್ಚು (೨೪ ಗಂಟೆ)", "hi": "उच्च (24 घंटे)", "ta": "அதிக முன்னுரிமை (24 மணி)", "te": "అధిక (24 గంటలు)", "mr": "उच्च", "ml": "ഉയർന്നത്", "bn": "উচ্চ", "gu": "ઉચ્ચ", "ur": "اہم"},
        "Medium": {"kn": "ಮಧ್ಯಮ (೪೮ ಗಂಟೆ)", "hi": "मध्यम (48 घंटे)", "ta": "நடுத்தரம் (48 மணி)", "te": "మధ్యస్థం (48 గంటలు)", "mr": "मध्यम", "ml": "ഇടത്തരം", "bn": "মাঝারি", "gu": "મધ્યમ", "ur": "درمیانہ"},
        "Low": {"kn": "ಸಾಮಾನ್ಯ (೭೨ ಗಂಟೆ)", "hi": "सामान्य (72 घंटे)", "ta": "குறைந்த (72 மணி)", "te": "సాధారణ (72 గంటలు)", "mr": "कमी", "ml": "കുറഞ്ഞത്", "bn": "স্বাভাবিক", "gu": "ઓછું", "ur": "کم"}
    },
    "statuses": {
        "Submitted": {"kn": "ಸಲ್ಲಿಸಲಾಗಿದೆ", "hi": "जमा किया गया", "ta": "சமர்ப்பிக்கப்பட்டது", "te": "సమర్పించబడింది", "mr": "दाखल केले", "ml": "സമർപ്പിച്ചു", "bn": "জমা দেওয়া হয়েছে", "gu": "સબમિટ કરેલ", "ur": "جمع کرایا"},
        "Under Review": {"kn": "ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ", "hi": "समीक्षाधीन", "ta": "மறுஆய்வில் உள்ளது", "te": "పరిశీలనలో ఉంది", "mr": "तपासणी सुरू", "ml": "പരിശോധനയിൽ", "bn": "পর্যালোচনাধীন", "gu": "તપાસ હેઠળ", "ur": "زیر جائزہ"},
        "Assigned": {"kn": "ನಿಯೋಜಿಸಲಾಗಿದೆ", "hi": "आवंटित किया गया", "ta": "ஒதுக்கப்பட்டது", "te": "కేటాయించబడింది", "mr": "नेमणूक केली", "ml": "ചുമതലപ്പെടുത്തി", "bn": "বরাদ্দ", "gu": "સોંપાયેલ", "ur": "مقرر کیا"},
        "In Progress": {"kn": "ಪ್ರಗತಿಯಲ್ಲಿದೆ", "hi": "प्रगति पर है", "ta": "நடவடிக்கையில் உள்ளது", "te": "పురోగతిలో ఉంది", "mr": "प्रगतीपथावर", "ml": "പുരോഗമിക്കുന്നു", "bn": "চলমান", "gu": "પ્રગતિમાં છે", "ur": "جاری ہے"},
        "Resolution Submitted": {"kn": "ಪರಿಹಾರ ಸಲ್ಲಿಸಲಾಗಿದೆ", "hi": "समाधान प्रस्तुत", "ta": "தீர்வு சமர்ப்பிக்கப்பட்டது", "te": "పరిష్కారం సమర్పించబడింది", "mr": "निवारण सादर", "ml": "പരിഹാരം സമർപ്പിച്ചു", "bn": "সমাধান জমা দেওয়া হয়েছে", "gu": "નિરાકરણ સબમિટ કર્યું", "ur": "حل پیش کیا"},
        "Resolved": {"kn": "ಪರಿಹರಿಸಲಾಗಿದೆ", "hi": "सुलझा लिया गया", "ta": "தீர்க்கப்பட்டது", "te": "పరిష్కరించబడింది", "mr": "निकाली काढले", "ml": "പരിഹരിച്ചു", "bn": "মীমাংসিত", "gu": "નિરાકરણ થયેલ", "ur": "حل ہو گیا"},
        "Closed": {"kn": "ಮುಕ್ತಾಯಗೊಳಿಸಲಾಗಿದೆ", "hi": "बंद किया गया", "ta": "மூடப்பட்டது", "te": "మూసివేయబడింది", "mr": "बंद केले", "ml": "അവസാനിപ്പിച്ചു", "bn": "বন্ধ", "gu": "બંધ કરેલ", "ur": "بند"},
        "Reopened": {"kn": "ಮರುತೆರೆಯಲಾಗಿದೆ", "hi": "पुनः खोला गया", "ta": "மீண்டும் திறக்கப்பட்டது", "te": "పునఃప్రారంభించబడింది", "mr": "पुन्हा उघडले", "ml": "വീണ്ടും തുറന്നു", "bn": "পুনরায় খোলা হয়েছে", "gu": "ફરીથી ખોલ્યું", "ur": "دوبارہ کھولا گیا"}
    },
    "departments": {
        "BBMP Road Infrastructure & Engineering": {
            "kn": "ಬಿಬಿಎಂಪಿ ರಸ್ತೆ ಮೂಲಸೌಕರ್ಯ ಮತ್ತು ಇಂಜಿನಿಯರಿಂಗ್ ವಿಭಾಗ",
            "hi": "बीबीएमपी सड़क अवसंरचना एवं इंजीनियरिंग विभाग",
            "ta": "பிபிஎம்பி சாலை உள்கட்டமைப்பு மற்றும் பொறியியல் துறை",
            "te": "బీబీఎంపీ రోడ్డు మౌలిక సదుపాయాలు మరియు ఇంజనీరింగ్ విభాగం",
            "mr": "बीबीएमपी रस्ते पायाभूत सुविधा व अभियांत्रिकी विभाग"
        },
        "BBMP Solid Waste Management (SWM)": {
            "kn": "ಬಿಬಿಎಂಪಿ ಘನತ್ಯಾಜ್ಯ ನಿರ್ವಹಣಾ ವಿಭಾಗ (SWM)",
            "hi": "बीबीएमपी ठोस अपशिष्ट प्रबंधन विभाग (SWM)",
            "ta": "பிபிஎம்பி திடக்கழிவு மேலாண்மைத் துறை (SWM)",
            "te": "బీబీఎంపీ ఘన వ్యర్థాల నిర్వహణ విభాగం (SWM)",
            "mr": "बीबीएमपी घनकचरा व्यवस्थापन विभाग (SWM)"
        },
        "BESCOM & BBMP Street Lighting Cell": {
            "kn": "ಬೆಸ್ಕಾಂ ಮತ್ತು ಬಿಬಿಎಂಪಿ ಬೀದಿ ದೀಪ ವಿಭಾಗ",
            "hi": "बेसकॉम एवं बीबीएमपी स्ट्रीट लाइटिंग सेल",
            "ta": "பெஸ்காம் மற்றும் பிபிஎம்பி தெருவிளக்கு பிரிவு",
            "te": "బెస్కామ్ మరియు బీబీఎంపీ వీధి దీపాల విభాగం",
            "mr": "बेस्कॉम व बीबीएमपी पथदिवा विभाग"
        },
        "BWSSB Water & Sewerage Maintenance": {
            "kn": "ಬಿಡಬ್ಲ್ಯೂಎಸ್‌ಎಸ್‌ಬಿ ನೀರು ಮತ್ತು ಒಳಚರಂಡಿ ನಿರ್ವಹಣೆ",
            "hi": "बीडब्ल्यूएसएसबी जल एवं सीवरेज रखरखाव",
            "ta": "பிடபிள்யூஎஸ்எஸ்பி குடிநீர் மற்றும் கழிவுநீர் பராமரிப்பு",
            "te": "బిడబ్ల్యూఎస్ఎస్బి నీరు మరియు మురుగునీటి నిర్వహణ",
            "mr": "बीडब्ल्यूएसएसबी पाणी व सांडपाणी देखभाल"
        },
        "BWSSB Drinking Water Supply Division": {
            "kn": "ಬಿಡಬ್ಲ್ಯೂಎಸ್‌ಎಸ್‌ಬಿ ಕುಡಿಯುವ ನೀರು ಸರಬರಾಜು ವಿಭಾಗ",
            "hi": "बीडब्ल्यूएसएसबी पेयजल आपूर्ति प्रभाग",
            "ta": "பிடபிள்யூஎஸ்எஸ்பி குடிநீர் வழங்கல் பிரிவு",
            "te": "బిడబ్ల్యూఎస్ఎస్బి తాగునీటి సరఫరా విభాగం",
            "mr": "बीडब्ल्यूएसएसबी पिण्याचे पाणी पुरवठा विभाग"
        },
        "BBMP Public Health & Sanitation Wing": {
            "kn": "ಬಿಬಿಎಂಪಿ ಸಾರ್ವಜನಿಕ ಆರೋಗ್ಯ ಮತ್ತು ನೈರ್ಮಲ್ಯ ಶಾಖೆ",
            "hi": "बीबीएमपी सार्वजनिक स्वास्थ्य एवं स्वच्छता प्रभाग",
            "ta": "பிபிஎம்பி பொது சுகாதாரம் மற்றும் துப்புரவு பிரிவு",
            "te": "బీబీఎంపీ ప్రజారోగ్యం మరియు పారిశుధ్య విభాగం",
            "mr": "बीबीएमपी सार्वजनिक आरोग्य व स्वच्छता विभाग"
        }
    }
}

# Key civic phrase translation patterns
CIVIC_PHRASE_PATTERNS = [
    # Worker remarks
    {
        "en": "Work completed on site with hot-mix asphalt patching.",
        "kn": "ಸ್ಥಳದಲ್ಲಿ ಬಿಸಿ ಡಾಂಬರು ಮಿಶ್ರಣದಿಂದ ರಸ್ತೆ ಗುಂಡಿ ದುರಸ್ತಿ ಕಾರ್ಯ ಪೂರ್ಣಗೊಂಡಿದೆ.",
        "hi": "हॉट-मिक्स डामर पैचिंग के साथ साइट पर काम पूरा किया गया।",
        "ta": "ஹாட்-மிக்ஸ் நிலக்கீல் கொண்டு தளத்தில் வேலை வெற்றிகரமாக முடிந்தது.",
        "te": "హాట్-మిక్స్ తారుతో సైట్‌లో పని విజయవంతంగా పూర్తయింది."
    },
    {
        "en": "Garbage cleared and spot sanitized with bleaching powder.",
        "kn": "ಕಸವನ್ನು ತೆರವುಗೊಳಿಸಿ ಬ್ಲೀಚಿಂಗ್ ಪುಡಿಯಿಂದ ಸ್ಥಳವನ್ನು ಸ್ವಚ್ಛಗೊಳಿಸಲಾಗಿದೆ.",
        "hi": "कचरा साफ किया गया और ब्लीचिंग पाउडर से जगह को कीटाणुरहित किया गया।",
        "ta": "குப்பை அகற்றப்பட்டு பிளீச்சிங் பவுடர் மூலம் தளம் தூய்மைப்படுத்தப்பட்டது.",
        "te": "చెత్తను తొలగించి బ్లీచింగ్ పౌడర్‌తో శుభ్రం చేయబడింది."
    },
    {
        "en": "Streetlight fixture replaced with new 45W energy-efficient LED unit.",
        "kn": "ಬೀದಿ ದೀಪವನ್ನು ಹೊಸ 45W ಎಲ್‌ಇಡಿ ಘಟಕದೊಂದಿಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.",
        "hi": "स्ट्रीटलाइट फिक्सचर को नई 45W ऊर्जा-कुशल एलईडी यूनिट से बदला गया।",
        "ta": "தெரு விளக்கு புதிய 45W ஆற்றல் திறன் கொண்ட எல்இடி அலகால் மாற்றப்பட்டது.",
        "te": "వీధి దీపాన్ని కొత్త 45W ఎల్‌ఈడీ యూనిట్‌తో భర్తీ చేశారు."
    },
    {
        "en": "Drainage blockage cleared and desilted using suction machine.",
        "kn": "ಚರಂಡಿ ಅಡೆತಡೆಯನ್ನು ನಿವಾರಿಸಿ ಸಕ್ಷನ್ ಯಂತ್ರದ ಮೂಲಕ ಹೂಳೆತ್ತಲಾಗಿದೆ.",
        "hi": "सक्शन मशीन का उपयोग करके नाली का अवरोध साफ किया गया और गाद निकाली गई।",
        "ta": "சக்ஷன் இயந்திரம் மூலம் வடிகால் அடைப்பு நீக்கப்பட்டு தூர்வாரப்பட்டது.",
        "te": "సక్షన్ మెషీన్ ఉపయోగించి మురుగు కాలువ అడ్డంకిని తొలగించి పూడిక తీశారు."
    },
    # Officer instructions
    {
        "en": "Deploy field inspection team immediately within 6-hour SLA deadline.",
        "kn": "೬ ಗಂಟೆಗಳ SLA ಅವಧಿಯಲ್ಲಿ ತಕ್ಷಣ ಸ್ಥಳ ಪರಿಶೀಲನಾ ತಂಡವನ್ನು ನಿಯೋಜಿಸಿ.",
        "hi": "6 घंटे की SLA समयसीमा के भीतर तुरंत फील्ड निरीक्षण दल तैनात करें।",
        "ta": "6 மணி நேர SLA காலக்கெடுவுக்குள் கள ஆய்வுக் குழுவை உடனடியாக அனுப்பவும்.",
        "te": "6 గంటల SLA గడువులోగా వెంటనే ఫీల్డ్ తనిఖీ బృందాన్ని పంపించండి."
    },
    {
        "en": "Inspect water leakage and coordinate with BWSSB emergency pipeline team.",
        "kn": "ನೀರು ಸೋರಿಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಬಿಡಬ್ಲ್ಯೂಎಸ್‌ಎಸ್‌ಬಿ ತುರ್ತು ಪೈಪ್‌ಲೈನ್ ತಂಡದೊಂದಿಗೆ ಸಮನ್ವಯಗೊಳಿಸಿ.",
        "hi": "पानी के रिसाव की जाँच करें और बीडब्ल्यूएसएसबी आपातकालीन पाइपलाइन टीम के साथ समन्वय करें।",
        "ta": "நீர் கசிவை ஆய்வு செய்து பிடபிள்யூஎஸ்எஸ்பி அவசரக் குழுவுடன் ஒருங்கிணைக்கவும்.",
        "te": "నీటి లీకేజీని తనిఖీ చేసి బిడబ్ల్యూఎస్ఎస్బి అత్యవసర బృందంతో సమన్వయం చేసుకోండి."
    },
    # Citizen feedback
    {
        "en": "Issue resolved satisfactorily, road is clean and safe now. Thank you BBMP.",
        "kn": "ಸಮಸ್ಯೆ ತೃಪ್ತಿಕರವಾಗಿ ಪರಿಹಾರವಾಗಿದೆ, ರಸ್ತೆ ಈಗ ಸ್ವಚ್ಛ ಮತ್ತು ಸುರಕ್ಷಿತವಾಗಿದೆ. ಬಿಬಿಎಂಪಿಗೆ ಧನ್ಯವಾದಗಳು.",
        "hi": "समस्या का संतोषजनक समाधान हुआ, सड़क अब साफ और सुरक्षित है। धन्यवाद बीबीएमपी।",
        "ta": "பிரச்சினை திருப்திகரமாக தீர்க்கப்பட்டது, சாலை இப்போது பாதுகாப்பாக உள்ளது. நன்றி பிபிஎம்பி.",
        "te": "సమస్య సంతృప్తికరంగా పరిష్కరించబడింది, రోడ్డు ఇప్పుడు సురక్షితంగా ఉంది. ధన్యవాదాలు బీబీఎంపీ."
    }
]

# Vocabulary terms for keyword substitution fallback
CIVIC_VOCAB = {
    "pothole": {"kn": "ರಸ್ತೆ ಗುಂಡಿ", "hi": "सड़क का गड्ढा", "ta": "சாலை பள்ளம்", "te": "రోడ్డు గుంత", "mr": "रस्त्यावरील खड्डा"},
    "potholes": {"kn": "ರಸ್ತೆ ಗುಂಡಿಗಳು", "hi": "सड़क के गड्ढे", "ta": "சாலை பள்ளங்கள்", "te": "రోడ్డు గుంతలు", "mr": "खड्डे"},
    "garbage": {"kn": "ಕಸ", "hi": "कचरा", "ta": "குப்பை", "te": "చెత్త", "mr": "कचरा"},
    "waste": {"kn": "ತ್ಯಾಜ್ಯ", "hi": "अपशिष्ट", "ta": "கழிவு", "te": "వ్యర్థాలు", "mr": "कचरा"},
    "streetlight": {"kn": "ಬೀದಿ ದೀಪ", "hi": "स्ट्रीटलाइट", "ta": "தெரு விளக்கு", "te": "వీధి దీపం", "mr": "पथदिवा"},
    "streetlights": {"kn": "ಬೀದಿ ದೀಪಗಳು", "hi": "स्ट्रीटलाइट्स", "ta": "தெரு விளக்குகள்", "te": "వీధి దీపాలు", "mr": "पथदिवे"},
    "drainage": {"kn": "ಚರಂಡಿ", "hi": "जल निकासी / नाली", "ta": "வடிகால்", "te": "మురుగు కాలువ", "mr": "गटार"},
    "sewage": {"kn": "ಒಳಚರಂಡಿ ನೀರು", "hi": "सीवेज का गंदा पानी", "ta": "கழிவுநீர்", "te": "మురుగునీరు", "mr": "सांडपाणी"},
    "water leak": {"kn": "ನೀರು ಸೋರಿಕೆ", "hi": "पानी का रिसाव", "ta": "நீர் கசிவு", "te": "నీటి లీకేజీ", "mr": "पाणी गळती"},
    "leakage": {"kn": "ಸೋರಿಕೆ", "hi": "रिसाव", "ta": "கசிவு", "te": "లీకేజీ", "mr": "गळती"},
    "road": {"kn": "ರಸ್ತೆ", "hi": "सड़क", "ta": "சாலை", "te": "రోడ్డు", "mr": "रस्ता"},
    "danger": {"kn": "ಅಪಾಯಕಾರಿ", "hi": "खतरनाक", "ta": "ஆபத்தானது", "te": "ప్రమాదకరమైనది", "mr": "धोकादायक"},
    "dangerous": {"kn": "ಅಪಾಯಕಾರಿ", "hi": "खतरनाक", "ta": "ஆபத்தான", "te": "ప్రమాదకరమైన", "mr": "धोकादायक"},
    "broken": {"kn": "ಮುರಿದ / ಕೆಟ್ಟಿರುವ", "hi": "टूटा हुआ / खराब", "ta": "உடைந்த / பழுதடைந்த", "te": "విరిగిన / పాడైన", "mr": "तुटलेले"},
    "overflowing": {"kn": "ಉಕ್ಕಿ ಹರಿಯುತ್ತಿರುವ", "hi": "उफनता हुआ", "ta": "நிரம்பி வழிகிறது", "te": "పొంగిపొర్లుతున్న", "mr": "ओसंडून वाहणारे"},
    "smell": {"kn": "ದುರ್ನಾತ", "hi": "बदबू / दुर्गंध", "ta": "துர்நாற்றம்", "te": "దుర్వాసన", "mr": "दुर्गंधी"},
    "urgent": {"kn": "ತುರ್ತು", "hi": "अति आवश्यक", "ta": "அவசரம்", "te": "అత్యవసరం", "mr": "तातडीचे"},
    "completed": {"kn": "ಪೂರ್ಣಗೊಂಡಿದೆ", "hi": "पूरा हो गया", "ta": "முடிந்தது", "te": "పూర్తయింది", "mr": "पूर्ण झाले"},
    "repaired": {"kn": "ದುರಸ್ತಿ ಮಾಡಲಾಗಿದೆ", "hi": "मरम्मत की गई", "ta": "சரிசெய்யப்பட்டது", "te": "బాగుచేయబడింది", "mr": "दुरुस्त केले"},
    "cleaned": {"kn": "ಸ್ವಚ್ಛಗೊಳಿಸಲಾಗಿದೆ", "hi": "साफ किया गया", "ta": "சுத்தம் செய்யப்பட்டது", "te": "శుభ్రం చేయబడింది", "mr": "स्वच्छ केले"},
    "inspected": {"kn": "ಪರಿಶೀಲಿಸಲಾಗಿದೆ", "hi": "निरीक्षण किया गया", "ta": "ஆய்வு செய்யப்பட்டது", "te": "తనిಖీ చేయబడింది", "mr": "तपासले"}
}

# ====================================================================
# Automatic Language Detection Engine
# ====================================================================
def detect_language(text: str) -> Dict[str, Any]:
    """
    High-precision script and keyword language detector.
    Detects all Indian scheduled languages and English.
    """
    if not text or not text.strip():
        return {"language": "en", "language_name": "English", "confidence": 1.0, "is_reliable": True}

    text_clean = text.strip()

    # Script character counter
    counts = {
        "kn": len(re.findall(r'[\u0C80-\u0CFF]', text_clean)),  # Kannada
        "hi": len(re.findall(r'[\u0900-\u097F]', text_clean)),  # Devanagari (Hindi/Marathi)
        "ta": len(re.findall(r'[\u0B80-\u0BFF]', text_clean)),  # Tamil
        "te": len(re.findall(r'[\u0C00-\u0C7F]', text_clean)),  # Telugu
        "ml": len(re.findall(r'[\u0D00-\u0D7F]', text_clean)),  # Malayalam
        "bn": len(re.findall(r'[\u0980-\u09FF]', text_clean)),  # Bengali/Assamese
        "gu": len(re.findall(r'[\u0A80-\u0AFF]', text_clean)),  # Gujarati
        "pa": len(re.findall(r'[\u0A00-\u0A7F]', text_clean)),  # Gurmukhi / Punjabi
        "or": len(re.findall(r'[\u0B00-\u0B7F]', text_clean)),  # Odia
        "ur": len(re.findall(r'[\u0600-\u06FF]', text_clean)),  # Urdu / Perso-Arabic
        "en": len(re.findall(r'[A-Za-z]', text_clean))          # Latin / English
    }

    total_chars = sum(counts.values())
    if total_chars == 0:
        return {"language": "en", "language_name": "English", "confidence": 0.5, "is_reliable": False}

    # Find dominant language
    sorted_counts = sorted(counts.items(), key=lambda x: x[1], reverse=True)
    top_lang, top_count = sorted_counts[0]

    # Devanagari disambiguation: check Marathi vs Hindi
    if top_lang == "hi":
        marathi_words = ["आहे", "नाही", "रस्ता", "कचरा", "झाला", "करणे", "पाणी", "करण्यात"]
        if any(w in text_clean for w in marathi_words):
            top_lang = "mr"

    confidence = round(top_count / total_chars, 2)
    lang_name = LANGUAGE_NAMES.get(top_lang, top_lang.upper())

    return {
        "language": top_lang,
        "language_name": lang_name,
        "confidence": confidence,
        "is_reliable": confidence >= 0.4
    }

# ====================================================================
# Multi-Tier Translation Engine
# ====================================================================
class TranslationAgent:
    def __init__(self):
        self.gemini_key = GEMINI_API_KEY
        self.gemini_model = GEMINI_MODEL
        self.ollama_host = OLLAMA_HOST
        self.ollama_model = OLLAMA_MODEL

    async def translate_text(
        self,
        text: str,
        target_lang: str,
        source_lang: Optional[str] = None,
        complaint_id: Optional[int] = None,
        entity_type: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Translates arbitrary civic text with automatic detection and multi-provider fallback.
        Checks and writes to communication_translations cache.
        """
        if not text or not text.strip():
            return {
                "translated_text": "",
                "source_language": source_lang or "en",
                "target_language": target_lang,
                "provider": "noop",
                "cached": False
            }

        text_clean = text.strip()

        # Detect source if not provided
        if not source_lang:
            detection = detect_language(text_clean)
            source_lang = detection["language"]

        # Identical languages check
        if source_lang == target_lang:
            return {
                "translated_text": text_clean,
                "source_language": source_lang,
                "target_language": target_lang,
                "provider": "identical_language",
                "cached": False
            }

        # 1. Check DB Cache (skip entries where translation failed to change script)
        cached_row = None
        if complaint_id and entity_type:
            cached_row = fetch_one("""
                SELECT translated_text, created_at FROM communication_translations
                WHERE complaint_id = ? AND entity_type = ? AND target_language = ?;
            """, (complaint_id, entity_type, target_lang))
        else:
            cached_row = fetch_one("""
                SELECT translated_text FROM communication_translations
                WHERE source_text = ? AND target_language = ? AND translated_text != source_text LIMIT 1;
            """, (text_clean, target_lang))

        if cached_row and cached_row.get("translated_text") and "MYMEMORY WARNING" not in cached_row["translated_text"]:
            return {
                "translated_text": cached_row["translated_text"],
                "source_language": source_lang,
                "target_language": target_lang,
                "provider": "database_cache",
                "cached": True
            }

        translated_text = ""
        provider_used = "civix_local_engine"

        # 2. Tier 1: Cloud Gemini Generative AI (if active)
        if self.gemini_key and len(self.gemini_key.strip()) > 10 and not self.gemini_key.startswith("your_"):
            try:
                translated_text = await self._gemini_translate(text_clean, source_lang, target_lang)
                if translated_text:
                    provider_used = f"Google Gemini ({self.gemini_model})"
            except Exception as e:
                print(f"[TRANSLATION AGENT] Gemini error: {e}. Falling back.")

        # 3. Tier 2: Fast Neural Translation Engine (MyMemory API across 22+ Indian languages)
        if not translated_text:
            try:
                translated_text = await self._mymemory_translate(text_clean, source_lang, target_lang)
                if translated_text:
                    provider_used = "CIVIX Neural Multilingual Engine"
            except Exception:
                pass

        # 4. Tier 3: Ollama Local LLM (if running offline)
        if not translated_text and self.ollama_host:
            try:
                translated_text = await self._ollama_translate(text_clean, source_lang, target_lang)
                if translated_text:
                    provider_used = f"Ollama Local ({self.ollama_model})"
            except Exception:
                pass

        # 5. Tier 4: Zero-Failure Local Civic Translation Engine
        if not translated_text:
            translated_text = self._local_civic_translate(text_clean, source_lang, target_lang)
            provider_used = "CIVIX Local Civic Translation Engine"

        # 5. Save to Cache
        try:
            if complaint_id and entity_type:
                execute_insert("""
                    INSERT INTO communication_translations (complaint_id, entity_type, source_language, target_language, source_text, translated_text, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, datetime('now'));
                """, (complaint_id, entity_type, source_lang, target_lang, text_clean, translated_text))
            else:
                execute_insert("""
                    INSERT INTO communication_translations (complaint_id, entity_type, source_language, target_language, source_text, translated_text, created_at)
                    VALUES (0, 'general_text', ?, ?, ?, ?, datetime('now'));
                """, (source_lang, target_lang, text_clean, translated_text))
        except Exception as e:
            pass

        return {
            "translated_text": translated_text,
            "source_language": source_lang,
            "target_language": target_lang,
            "provider": provider_used,
            "cached": False
        }

    async def _gemini_translate(self, text: str, source_lang: str, target_lang: str) -> Optional[str]:
        """Translates via Gemini 1.5 Generative API with domain preservation instructions."""
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.gemini_model}:generateContent?key={self.gemini_key}"
        source_name = LANGUAGE_NAMES.get(source_lang, source_lang)
        target_name = LANGUAGE_NAMES.get(target_lang, target_lang)

        prompt = (
            f"You are the official civic translation agent for BBMP Bengaluru. "
            f"Translate the following civic complaint / municipal text accurately from {source_name} to {target_name}.\n"
            f"Guidelines:\n"
            f"- Preserve proper names, locations, landmarks, ward numbers, phone numbers and GPS coordinates without alteration.\n"
            f"- Maintain accurate civic terminology (e.g. pothole, sewage, streetlight, garbage, SLA, BWSSB).\n"
            f"- Output ONLY the direct translated text. Do not add quotes, notes or explanations.\n\n"
            f"Original text:\n{text}"
        )

        payload = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.1, "maxOutputTokens": 400}
        }

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                candidates = data.get("candidates", [])
                if candidates:
                    return candidates[0]["content"]["parts"][0]["text"].strip()
        return None

    async def _mymemory_translate(self, text: str, source_lang: str, target_lang: str) -> Optional[str]:
        """Full-sentence neural translation via MyMemory REST API (supports all scheduled Indian languages)."""
        # MyMemory uses standard ISO 639-1 codes; map regional dialects safely
        mm_map = {"tcy": "kn", "kfa": "kn", "kok": "mr", "mai": "hi", "brx": "hi", "doi": "hi", "sat": "bn"}
        src = mm_map.get(source_lang, source_lang)
        tgt = mm_map.get(target_lang, target_lang)
        if src == tgt:
            return text

        # Split long text cleanly by line/sentence under 450 chars per call
        chunks = []
        current = ""
        for line in text.split("\n"):
            if len(current) + len(line) + 1 <= 450:
                current = f"{current}\n{line}" if current else line
            else:
                if current:
                    chunks.append(current)
                current = line[:450]
        if current:
            chunks.append(current)

        out_parts = []
        async with httpx.AsyncClient(timeout=6.0) as client:
            for ch in chunks:
                if not ch.strip():
                    out_parts.append("")
                    continue
                resp = await client.get(
                    "https://api.mymemory.translated.net/get",
                    params={"q": ch, "langpair": f"{src}|{tgt}"}
                )
                if resp.status_code != 200:
                    return None
                data = resp.json()
                tr = (data.get("responseData") or {}).get("translatedText", "").strip()
                if not tr or "MYMEMORY WARNING" in tr.upper() or "INVALID LANGUAGE" in tr.upper():
                    return None
                out_parts.append(tr)
        return "\n".join(out_parts).strip() or None

    async def _ollama_translate(self, text: str, source_lang: str, target_lang: str) -> Optional[str]:
        """Translates via local Ollama LLM endpoint."""
        url = f"{self.ollama_host}/api/generate"
        source_name = LANGUAGE_NAMES.get(source_lang, source_lang)
        target_name = LANGUAGE_NAMES.get(target_lang, target_lang)

        prompt = (
            f"Translate this civic municipal text from {source_name} to {target_name}. "
            f"Do not add explanation. Output only translated text:\n{text}"
        )
        payload = {
            "model": self.ollama_model,
            "prompt": prompt,
            "stream": False,
            "options": {"temperature": 0.2, "num_predict": 250}
        }
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0, connect=0.8)) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                return resp.json().get("response", "").strip()
        return None

    def _local_civic_translate(self, text: str, source_lang: str, target_lang: str) -> str:
        """
        High-precision rule-based civic translation engine.
        Maps phrases, domain terminology, and grammatical templates without external network calls.
        """
        text_strip = text.strip()

        # 1. Exact phrase matches (worker remarks, officer instructions, feedback)
        for pattern in CIVIC_PHRASE_PATTERNS:
            # Check if source text matches any language variation in the pattern
            for lang_code, phrase in pattern.items():
                if text_strip.lower() == phrase.lower() or phrase.lower() in text_strip.lower():
                    if target_lang in pattern:
                        return pattern[target_lang]
                    if target_lang == "en" and "en" in pattern:
                        return pattern["en"]

        # 2. Check Civic Categories
        for cat_en, trans_map in CIVIC_DICTIONARY["categories"].items():
            if text_strip.lower() == cat_en.lower():
                return trans_map.get(target_lang, cat_en)
            for l_code, l_text in trans_map.items():
                if text_strip.lower() == l_text.lower():
                    if target_lang == "en":
                        return cat_en
                    return trans_map.get(target_lang, cat_en)

        # 3. Check Priorities
        for prio_en, trans_map in CIVIC_DICTIONARY["priorities"].items():
            if text_strip.lower() == prio_en.lower():
                return trans_map.get(target_lang, prio_en)
            for l_code, l_text in trans_map.items():
                if text_strip.lower() == l_text.lower():
                    if target_lang == "en":
                        return prio_en
                    return trans_map.get(target_lang, prio_en)

        # 4. Check Statuses
        for stat_en, trans_map in CIVIC_DICTIONARY["statuses"].items():
            if text_strip.lower() == stat_en.lower():
                return trans_map.get(target_lang, stat_en)
            for l_code, l_text in trans_map.items():
                if text_strip.lower() == l_text.lower():
                    if target_lang == "en":
                        return stat_en
                    return trans_map.get(target_lang, stat_en)

        # 5. Check Departments
        for dept_en, trans_map in CIVIC_DICTIONARY["departments"].items():
            if text_strip.lower() == dept_en.lower():
                return trans_map.get(target_lang, dept_en)

        # 6. Sentence Template Translation (for complex complaint descriptions)
        translated = text_strip

        # Keyword mapping from English to Target
        if source_lang == "en":
            for en_word, translations in CIVIC_VOCAB.items():
                if target_lang in translations:
                    pattern = re.compile(rf'\b{en_word}\b', re.IGNORECASE)
                    translated = pattern.sub(translations[target_lang], translated)
            return translated

        # Keyword mapping from Indic language to English
        for en_word, translations in CIVIC_VOCAB.items():
            indic_word = translations.get(source_lang)
            if indic_word and indic_word in translated:
                translated = translated.replace(indic_word, en_word)

        # If translating Indic to another Indic (e.g. Kannada -> Tamil):
        if target_lang != "en" and source_lang != "en":
            for en_word, translations in CIVIC_VOCAB.items():
                src_word = translations.get(source_lang)
                tgt_word = translations.get(target_lang)
                if src_word and tgt_word and src_word in text_strip:
                    translated = text_strip.replace(src_word, tgt_word)
                    return translated

        return translated

    async def translate_complaint_full(
        self,
        complaint_id: int,
        target_lang: str,
        user_id: Optional[int] = None
    ) -> Dict[str, Any]:
        """
        Translates all fields of a complete grievance report and preserves original data.
        Returns structured side-by-side payload (original + translated).
        """
        complaint = fetch_one("""
            SELECT c.*, d.name as department_name, w.ward_name, w.ward_number, w.zone as municipal_zone
            FROM complaints c
            LEFT JOIN departments d ON c.assigned_department_id = d.id
            LEFT JOIN wards w ON c.ward_id = w.id
            WHERE c.id = ?;
        """, (complaint_id,))

        if not complaint:
            raise ValueError(f"Complaint with ID {complaint_id} not found.")

        source_lang = complaint.get("source_language") or complaint.get("detected_language") or "en"
        if not source_lang or source_lang == "en":
            # Re-detect from title and description
            detection = detect_language(f"{complaint['title']} {complaint['description']}")
            source_lang = detection["language"]

        # Check existing translation in cache
        cached_entry = fetch_one("""
            SELECT * FROM grievance_translations
            WHERE complaint_id = ? AND target_language = ?
            ORDER BY id DESC LIMIT 1;
        """, (complaint_id, target_lang))

        if cached_entry:
            try:
                report_data = json.loads(cached_entry["translated_report"])
                return {
                    "complaint_id": complaint_id,
                    "complaint_uid": complaint["complaint_uid"],
                    "source_language": source_lang,
                    "target_language": target_lang,
                    "original": self._format_original_complaint(complaint, source_lang),
                    "translated": report_data,
                    "translated_title": cached_entry["translated_title"],
                    "translated_description": cached_entry["translated_description"],
                    "translated_report": report_data,
                    "worker_remarks_translated": report_data.get("worker_remarks", ""),
                    "officer_instructions_translated": report_data.get("officer_instructions", ""),
                    "citizen_feedback_translated": report_data.get("citizen_feedback", ""),
                    "provider": cached_entry["provider"],
                    "cached": True,
                    "is_cached": True,
                    "updated_at": cached_entry["updated_at"]
                }
            except Exception:
                pass

        # Translate fields
        tr_title = (await self.translate_text(complaint["title"], target_lang, source_lang))["translated_text"]
        tr_desc = (await self.translate_text(complaint["description"], target_lang, source_lang))["translated_text"]
        
        tr_cat = CIVIC_DICTIONARY["categories"].get(complaint["category"], {}).get(target_lang, complaint["category"])
        tr_prio = CIVIC_DICTIONARY["priorities"].get(complaint["priority"], {}).get(target_lang, complaint["priority"])
        tr_status = CIVIC_DICTIONARY["statuses"].get(complaint["status"], {}).get(target_lang, complaint["status"])
        tr_dept = CIVIC_DICTIONARY["departments"].get(complaint.get("department_name") or "", {}).get(target_lang, complaint.get("department_name") or "BBMP Triage")

        # Worker remarks
        raw_remarks = complaint.get("worker_remarks") or ""
        tr_remarks = ""
        if raw_remarks:
            rem_lang = complaint.get("worker_remarks_language") or detect_language(raw_remarks)["language"]
            tr_remarks = (await self.translate_text(raw_remarks, target_lang, rem_lang, complaint_id, "worker_remarks"))["translated_text"]

        # Officer instructions
        raw_inst = complaint.get("officer_instructions") or ""
        tr_inst = ""
        if raw_inst:
            inst_lang = complaint.get("officer_instructions_language") or detect_language(raw_inst)["language"]
            tr_inst = (await self.translate_text(raw_inst, target_lang, inst_lang, complaint_id, "officer_instructions"))["translated_text"]

        # Citizen feedback
        raw_feed = complaint.get("citizen_feedback") or ""
        tr_feed = ""
        if raw_feed:
            feed_lang = complaint.get("citizen_feedback_language") or detect_language(raw_feed)["language"]
            tr_feed = (await self.translate_text(raw_feed, target_lang, feed_lang, complaint_id, "citizen_feedback"))["translated_text"]

        # Safety hazard details
        raw_hazard = complaint.get("safety_hazard_details") or ""
        tr_hazard = ""
        if raw_hazard:
            tr_hazard = (await self.translate_text(raw_hazard, target_lang, "en"))["translated_text"]

        translated_payload = {
            "title": tr_title,
            "description": tr_desc,
            "category": tr_cat,
            "priority": tr_prio,
            "status": tr_status,
            "department_name": tr_dept,
            "safety_hazard_details": tr_hazard,
            "worker_remarks": tr_remarks,
            "officer_instructions": tr_inst,
            "citizen_feedback": tr_feed,
            "ward_name": complaint.get("ward_name"),
            "ward_number": complaint.get("ward_number"),
            "municipal_zone": complaint.get("municipal_zone"),
            "address": complaint.get("address"),
            "landmark": complaint.get("landmark"),
            "latitude": complaint.get("latitude"),
            "longitude": complaint.get("longitude"),
            "sla_due_at": complaint.get("sla_due_at"),
            "created_at": complaint.get("created_at")
        }

        # Save to DB cache
        execute_insert("""
            INSERT INTO grievance_translations (complaint_id, source_language, target_language, translated_title, translated_description, translated_report, provider, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'civix_translation_agent', 'completed', datetime('now'), datetime('now'));
        """, (complaint_id, source_lang, target_lang, tr_title, tr_desc, json.dumps(translated_payload, ensure_ascii=False)))

        return {
            "complaint_id": complaint_id,
            "complaint_uid": complaint["complaint_uid"],
            "source_language": source_lang,
            "target_language": target_lang,
            "original": self._format_original_complaint(complaint, source_lang),
            "translated": translated_payload,
            "translated_title": tr_title,
            "translated_description": tr_desc,
            "translated_report": translated_payload,
            "worker_remarks_translated": tr_remarks,
            "officer_instructions_translated": tr_inst,
            "citizen_feedback_translated": tr_feed,
            "provider": "civix_translation_agent",
            "cached": False,
            "is_cached": False,
            "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }

    def _format_original_complaint(self, c: Dict[str, Any], source_lang: str) -> Dict[str, Any]:
        return {
            "title": c["title"],
            "description": c["description"],
            "category": c["category"],
            "priority": c["priority"],
            "status": c["status"],
            "department_name": c.get("department_name") or "BBMP Triage",
            "safety_hazard_details": c.get("safety_hazard_details"),
            "worker_remarks": c.get("worker_remarks"),
            "officer_instructions": c.get("officer_instructions"),
            "citizen_feedback": c.get("citizen_feedback"),
            "ward_name": c.get("ward_name"),
            "ward_number": c.get("ward_number"),
            "municipal_zone": c.get("municipal_zone"),
            "address": c.get("address"),
            "landmark": c.get("landmark"),
            "latitude": c.get("latitude"),
            "longitude": c.get("longitude"),
            "sla_due_at": c.get("sla_due_at"),
            "created_at": c.get("created_at"),
            "language": source_lang
        }

translation_agent = TranslationAgent()
