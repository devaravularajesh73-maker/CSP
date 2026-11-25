"""
Bilingual Civic Complaints Dataset Generator for BBMP / Bengaluru Municipal Scenarios.
Generates realistic training data combining English and Kannada complaints with priority tags.
"""
import os
import csv
import random

# Categories aligned with municipal departments
CATEGORIES = [
    "Garbage Accumulation",
    "Potholes & Road Damage",
    "Broken Streetlights & Electrical",
    "Blocked Drainage & Sewage",
    "Water Leakage & Supply",
    "Public Health & Sanitation"
]

DATASET_ENTRIES = [
    # --- Garbage Accumulation (English) ---
    ("Huge pile of unsegregated domestic garbage dumped near the street corner, emitting unbearable stench.", "Garbage Accumulation", "High", "BBMP Solid Waste Management"),
    ("Garbage truck has not visited 5th Main Bellandur for over 4 days. Waste bins are overflowing onto the footpath.", "Garbage Accumulation", "Medium", "BBMP Solid Waste Management"),
    ("Commercial waste and rotten vegetables dumped by local vegetable vendors near market entrance.", "Garbage Accumulation", "Medium", "BBMP Solid Waste Management"),
    ("Plastic waste and debris dumped illegally in vacant plot creating severe health hazard and mosquito breeding.", "Garbage Accumulation", "High", "BBMP Solid Waste Management"),
    ("People dumping garbage bags directly into storm water drain near 14th cross HSR layout sector 3.", "Garbage Accumulation", "Urgent", "BBMP Solid Waste Management"),
    ("Garbage burning reported near railway line crossing, toxic smoke entering residential apartments.", "Garbage Accumulation", "Urgent", "BBMP Solid Waste Management"),
    ("Dead animal carcass lying uncollected on service road near Marathahalli bridge since yesterday morning.", "Garbage Accumulation", "Urgent", "BBMP Solid Waste Management"),
    ("Public dustbin broken and trash scattered all over pedestrian sidewalk.", "Garbage Accumulation", "Low", "BBMP Solid Waste Management"),
    ("Dry leaves and construction debris accumulated outside community park gate blocking pedestrian walkway.", "Garbage Accumulation", "Low", "BBMP Solid Waste Management"),
    ("Pourakarmikas not sweeping 2nd cross road regularly, dry waste piling up in corners.", "Garbage Accumulation", "Low", "BBMP Solid Waste Management"),
    ("Construction rubble and broken bricks dumped on pedestrian pavement causing obstruction.", "Garbage Accumulation", "Medium", "BBMP Solid Waste Management"),
    ("Overflowing community garbage container attracting stray cows and street dogs causing traffic chaos.", "Garbage Accumulation", "High", "BBMP Solid Waste Management"),
    ("Littering of plastic cups and packaging outside local food street, no dustbins provided.", "Garbage Accumulation", "Low", "BBMP Solid Waste Management"),
    ("Illegal midnight garbage dumping by commercial commercial auto tippers in open field.", "Garbage Accumulation", "High", "BBMP Solid Waste Management"),
    ("Pourakarmika auto tipper skipping collection in our lane for the last one week.", "Garbage Accumulation", "Medium", "BBMP Solid Waste Management"),

    # --- Garbage Accumulation (Kannada) ---
    ("ನಮ್ಮ ರಸ್ತೆಯ ಕೊನೆಯಲ್ಲಿ ಕಸದ ರಾಶಿ ಬಿದ್ದಿದೆ, ಮೂರು ದಿನಗಳಿಂದ ಪೌರಕಾರ್ಮಿಕರು ಬಂದಿಲ್ಲ.", "Garbage Accumulation", "Medium", "BBMP Solid Waste Management"),
    ("ಕಸ ವಿಲೇವಾರಿ ಆಗಿಲ್ಲ. ಕಸದ ತೊಟ್ಟಿ ತುಂಬಿ ರಸ್ತೆಗೆ ಚೆಲ್ಲಾಪಿಲ್ಲಿಯಾಗಿದೆ, ದುರ್ನಾತ ಹೆಚ್ಚಾಗಿದೆ.", "Garbage Accumulation", "High", "BBMP Solid Waste Management"),
    ("ಖಾಲಿ ನಿವೇಶನದಲ್ಲಿ ಪ್ಲಾಸ್ಟಿಕ್ ಮತ್ತು ತ್ಯಾಜ್ಯ ಸುರಿಯುತ್ತಿದ್ದಾರೆ, ಸೊಳ್ಳೆಗಳ ಕಾಟ ವಿಪರೀತವಾಗಿದೆ.", "Garbage Accumulation", "High", "BBMP Solid Waste Management"),
    ("ಬೆಳ್ಳಂದೂರು ಮುಖ್ಯ ರಸ್ತೆಯಲ್ಲಿ ಕಸದ ರಾಶಿಗೆ ಯಾರೋ ಬೆಂಕಿ ಹಚ್ಚಿದ್ದಾರೆ, ವಿಷಕಾರಿ ಹೊಗೆ ಬರುತ್ತಿದೆ.", "Garbage Accumulation", "Urgent", "BBMP Solid Waste Management"),
    ("ರಸ್ತೆಯ ಬದಿಯಲ್ಲಿ ಸತ್ತ ನಾಯಿಯ ದೇಹ ಬಿದ್ದಿದೆ, ತಕ್ಷಣವೇ ತೆಗೆಸಲು ವಿನಂತಿ.", "Garbage Accumulation", "Urgent", "BBMP Solid Waste Management"),
    ("ಮಾರುಕಟ್ಟೆ ಬಳಿ ಕೊಳೆತ ತರಕಾರಿ ಮತ್ತು ಕಸ ಎಸೆಯುತ್ತಿದ್ದಾರೆ, ನಡೆದಾಡಲು ಕಷ್ಟವಾಗಿದೆ.", "Garbage Accumulation", "Medium", "BBMP Solid Waste Management"),
    ("ಕಸದ ಆಟೋ ಕಳೆದ ಒಂದು ವಾರದಿಂದ ನಮ್ಮ ಗಲ್ಲಿಗೆ ಬಂದಿಲ್ಲ, ಮನೆಯಲ್ಲಿ ಕಸ ತುಂಬಿದೆ.", "Garbage Accumulation", "Medium", "BBMP Solid Waste Management"),
    ("ಉದ್ಯಾನವನದ ಮುಂದೆ ಒಣ ಎಲೆಗಳು ಮತ್ತು ತ್ಯಾಜ್ಯ ಕಸ ರಾಶಿ ಬಿದ್ದಿದೆ.", "Garbage Accumulation", "Low", "BBMP Solid Waste Management"),
    ("ಚರಂಡಿಗೆ ಪ್ಲಾಸ್ಟಿಕ್ ತ್ಯಾಜ್ಯ ಎಸೆಯುತ್ತಿದ್ದಾರೆ, ನೀರಿನ ಹರಿವು ನಿಂತಿದೆ.", "Garbage Accumulation", "Urgent", "BBMP Solid Waste Management"),
    ("ಕಸದ ತೊಟ್ಟಿ ಮುರಿದುಹೋಗಿದ್ದು ರಸ್ತೆಯಲ್ಲಿ ಕಸ ಹರಡಿದೆ.", "Garbage Accumulation", "Low", "BBMP Solid Waste Management"),

    # --- Potholes & Road Damage (English) ---
    ("Deep crater like pothole on 80 feet road Koramangala causing bike riders to lose balance and fall.", "Potholes & Road Damage", "Urgent", "BBMP Road Infrastructure"),
    ("Asphalt completely eroded after recent heavy rains, entire stretch filled with dangerous potholes.", "Potholes & Road Damage", "High", "BBMP Road Infrastructure"),
    ("Sunken trench dug for pipeline work left unpaved and unfilled, causing severe traffic jams.", "Potholes & Road Damage", "High", "BBMP Road Infrastructure"),
    ("Dangerous road cave-in near storm water drain, immediate barricading and resurfacing required.", "Potholes & Road Damage", "Urgent", "BBMP Road Infrastructure"),
    ("Multiple sharp potholes along outer ring road service lane near Ecospace tech park.", "Potholes & Road Damage", "High", "BBMP Road Infrastructure"),
    ("Speed breaker damaged with exposed metal reinforcement rebar threatening tires and vehicles.", "Potholes & Road Damage", "Urgent", "BBMP Road Infrastructure"),
    ("Road surface uneven and bumpy after shoddy asphalt patch work.", "Potholes & Road Damage", "Low", "BBMP Road Infrastructure"),
    ("Missing road curb stones and broken pavement tiles along pedestrian footpath.", "Potholes & Road Damage", "Low", "BBMP Road Infrastructure"),
    ("Manhole cover sunken 6 inches below road level creating hazardous dip for two wheelers at night.", "Potholes & Road Damage", "Urgent", "BBMP Road Infrastructure"),
    ("Large stones and loose gravel scattered on turning causing skidding of two wheelers.", "Potholes & Road Damage", "Medium", "BBMP Road Infrastructure"),
    ("Footpath slabs missing, pedestrians forced to walk on busy main road.", "Potholes & Road Damage", "Medium", "BBMP Road Infrastructure"),
    ("Road dug up for laying optical fiber cables and left unlevelled with mud piles.", "Potholes & Road Damage", "Medium", "BBMP Road Infrastructure"),
    ("Minor cracking and minor pothole forming on residential cross street.", "Potholes & Road Damage", "Low", "BBMP Road Infrastructure"),
    ("Divider barrier broken and concrete pieces lying on central lane of flyover.", "Potholes & Road Damage", "High", "BBMP Road Infrastructure"),

    # --- Potholes & Road Damage (Kannada) ---
    ("ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ, ನಿನ್ನೆ ಇಬ್ಬರು ಬೈಕ್ ಸವಾರರು ಬಿದ್ದು ಗಾಯಗೊಂಡಿದ್ದಾರೆ.", "Potholes & Road Damage", "Urgent", "BBMP Road Infrastructure"),
    ("ಮುಖ್ಯ ರಸ್ತೆಯಲ್ಲಿ ಆಳವಾದ ಗುಂಡಿಗಳು ಇದ್ದು ವಾಹನ ಚಲಾಯಿಸಲು ತುಂಬಾ ಕಷ್ಟವಾಗುತ್ತಿದೆ.", "Potholes & Road Damage", "High", "BBMP Road Infrastructure"),
    ("ರಸ್ತೆ ಅಗೆದು ಪೈಪ್ ಹಾಕಿದ ನಂತರ ಮುಚ್ಚದೆ ಹಾಗೇ ಬಿಟ್ಟಿದ್ದಾರೆ, ರಸ್ತೆ ಕುಸಿದಿದೆ.", "Potholes & Road Damage", "Urgent", "BBMP Road Infrastructure"),
    ("ಮಳೆಯಿಂದಾಗಿ ರಸ್ತೆಯ ಡಾಂಬರು ಸಂಪೂರ್ಣ ಕಿತ್ತುಹೋಗಿದೆ ಮತ್ತು ಕಲ್ಲುಗಳು ಚಲ್ಲಾಪಿಲ್ಲಿಯಾಗಿವೆ.", "Potholes & Road Damage", "High", "BBMP Road Infrastructure"),
    ("ಕಾಲುದಾರಿ ಪೇವ್ಮೆಂಟ್ ಸ್ಲ್ಯಾಬ್‌ಗಳು ಮುರಿದಿದ್ದು ಪಾದಚಾರಿಗಳು ರಸ್ತೆಯಲ್ಲಿ ನಡೆಯಬೇಕಾಗಿದೆ.", "Potholes & Road Damage", "Medium", "BBMP Road Infrastructure"),
    ("ಮ್ಯಾನ್‌ಹೋಲ್ ಮುಚ್ಚಳ ರಸ್ತೆ ಮಟ್ಟಕ್ಕಿಂತ ತಗ್ಗಾಗಿದ್ದು ರಾತ್ರಿ ಹೊತ್ತು ಅಪಾಯಕಾರಿಯಾಗಿದೆ.", "Potholes & Road Damage", "Urgent", "BBMP Road Infrastructure"),
    ("ವೇಗ ನಿಯಂತ್ರಕ (ಸ್ಪೀಡ್ ಬ್ರೇಕರ್) ಹಾನಿಗೊಳಗಾಗಿದ್ದು ವಾಹನಗಳಿಗೆ ಹಾನಿಯಾಗುತ್ತಿದೆ.", "Potholes & Road Damage", "Medium", "BBMP Road Infrastructure"),
    ("ಅಡ್ಡ ರಸ್ತೆಯಲ್ಲಿ ಸಣ್ಣ ಗುಂಡಿ ಬಿದ್ದಿದೆ, ದುರಸ್ತಿ ಮಾಡಿ.", "Potholes & Road Damage", "Low", "BBMP Road Infrastructure"),
    ("ರಸ್ತೆಯಲ್ಲಿ ಜಲ್ಲಿಕಲ್ಲುಗಳು ಹರಡಿದ್ದು ಬೈಕ್ ಸ್ಕಿಡ್ ಆಗುವ ಸಾಧ್ಯತೆಯಿದೆ.", "Potholes & Road Damage", "Medium", "BBMP Road Infrastructure"),

    # --- Broken Streetlights & Electrical (English) ---
    ("All street lights on 17th cross are completely dark for the past 5 days, unsafe for women and pedestrians.", "Broken Streetlights & Electrical", "High", "BESCOM / BBMP Electrical"),
    ("Electric wire snapped from pole and hanging dangerously low across the school pathway.", "Broken Streetlights & Electrical", "Urgent", "BESCOM / BBMP Electrical"),
    ("Streetlight pole sparking continuously during night near residential transformer.", "Broken Streetlights & Electrical", "Urgent", "BESCOM / BBMP Electrical"),
    ("Streetlight fixture bulb blinking erratically and making humming buzzing sound.", "Broken Streetlights & Electrical", "Low", "BESCOM / BBMP Electrical"),
    ("Underground cable junction box left open with exposed live wires near children park.", "Broken Streetlights & Electrical", "Urgent", "BESCOM / BBMP Electrical"),
    ("Transformer oil leakage noticed at bottom base on 4th cross road.", "Broken Streetlights & Electrical", "High", "BESCOM / BBMP Electrical"),
    ("Streetlight timer misconfigured, lights staying on throughout sunny daytime and off at night.", "Broken Streetlights & Electrical", "Low", "BESCOM / BBMP Electrical"),
    ("Broken streetlight post leaning precariously after a vehicle collided with it.", "Broken Streetlights & Electrical", "Urgent", "BESCOM / BBMP Electrical"),
    ("Sodium vapor street light fused and dark near bus stop shelter.", "Broken Streetlights & Electrical", "Medium", "BESCOM / BBMP Electrical"),
    ("Tree branches touching electric transmission lines and causing power sparks during breeze.", "Broken Streetlights & Electrical", "High", "BESCOM / BBMP Electrical"),
    ("Street lights not working on the entire flyover ramp creating pitch dark black spot.", "Broken Streetlights & Electrical", "High", "BESCOM / BBMP Electrical"),

    # --- Broken Streetlights & Electrical (Kannada) ---
    ("ನಮ್ಮ ಬೀದಿಯಲ್ಲಿ ಬೀದಿ ದೀಪಗಳು ಉರಿಯುತ್ತಿಲ್ಲ, ಕತ್ತಲೆಯಿಂದಾಗಿ ಮಹಿಳೆಯರು ನಡೆದಾಡಲು ಭಯಪಡುತ್ತಿದ್ದಾರೆ.", "Broken Streetlights & Electrical", "High", "BESCOM / BBMP Electrical"),
    ("ವಿದ್ಯುತ್ ಕಂಬದಿಂದ ವೈರ್ ತುಂಡಾಗಿ ನೆಲಕ್ಕೆ ಬಿದ್ದಿದೆ, ಜೀವ ಅಪಾಯ ತಕ್ಷಣ ಸರಿಪಡಿಸಿ.", "Broken Streetlights & Electrical", "Urgent", "BESCOM / BBMP Electrical"),
    ("ಟ್ರಾನ್ಸ್‌ಫಾರ್ಮರ್ ಬಳಿ ಶಾರ್ಟ್ ಸರ್ಕ್ಯೂಟ್ ಕಿಡಿಗಳು ಬರುತ್ತಿವೆ.", "Broken Streetlights & Electrical", "Urgent", "BESCOM / BBMP Electrical"),
    ("ಬೀದಿ ದೀಪದ ಕಂಬ ವಾಲಿದ್ದು ಯಾವುದೇ ಕ್ಷಣದಲ್ಲಾದರೂ ಬೀಳುವ ಸಾಧ್ಯತೆಯಿದೆ.", "Broken Streetlights & Electrical", "Urgent", "BESCOM / BBMP Electrical"),
    ("ಬೀದಿ ದೀಪ ಹಗಲಿನಲ್ಲಿ ಉರಿಯುತ್ತದೆ, ರಾತ್ರಿ ಆಫ್ ಆಗಿರುತ್ತದೆ.", "Broken Streetlights & Electrical", "Low", "BESCOM / BBMP Electrical"),
    ("ರಸ್ತೆಯ ಬದಿಯಲ್ಲಿರುವ ವಿದ್ಯುತ್ ಜಂಕ್ಷನ್ ಬಾಕ್ಸ್ ಮುಚ್ಚಳವಿಲ್ಲದೆ ತೆರೆದಿದೆ, ಮಕ್ಕಳಿಗೆ ಅಪಾಯ.", "Broken Streetlights & Electrical", "Urgent", "BESCOM / BBMP Electrical"),
    ("ಬಸ್ ನಿಲ್ದಾಣದ ಬಳಿ ಬೀದಿ ದೀಪದ ಬಲ್ಬ್ ಕೆಟ್ಟುಹೋಗಿದೆ.", "Broken Streetlights & Electrical", "Medium", "BESCOM / BBMP Electrical"),
    ("ಮರದ ಕೊಂಬೆಗಳು ವಿದ್ಯುತ್ ತಂತಿಗಳಿಗೆ ತಾಗುತ್ತಿದ್ದು ಕಿಡಿ ಬರುತ್ತಿದೆ.", "Broken Streetlights & Electrical", "High", "BESCOM / BBMP Electrical"),

    # --- Blocked Drainage & Sewage (English) ---
    ("Storm water drain completely choked with silt and polythene, black sewage water overflowing onto street.", "Blocked Drainage & Sewage", "Urgent", "BWSSB Water & Sewerage"),
    ("Underground sewer line manhole overflowing foul black sewage water into front porch of houses.", "Blocked Drainage & Sewage", "Urgent", "BWSSB Water & Sewerage"),
    ("Open storm water drain slab broken, foul smell and danger of pedestrian slipping inside.", "Blocked Drainage & Sewage", "High", "BWSSB Water & Sewerage"),
    ("Monsoon drain silt not removed, rainwater stagnant and entering shops during light showers.", "Blocked Drainage & Sewage", "High", "BWSSB Water & Sewerage"),
    ("Sewage mixing into roadside open gutter producing unbearable sewer gas odor.", "Blocked Drainage & Sewage", "High", "BWSSB Water & Sewerage"),
    ("Drain cover slab dislocated by tractor, creating large gap on walkway.", "Blocked Drainage & Sewage", "Medium", "BWSSB Water & Sewerage"),
    ("Stagnant green drainage water accumulated in side ditch causing heavy mosquito breeding.", "Blocked Drainage & Sewage", "Medium", "BWSSB Water & Sewerage"),
    ("Kitchen sink runoff overflowing into alleyway due to choked domestic outlet pipe.", "Blocked Drainage & Sewage", "Low", "BWSSB Water & Sewerage"),
    ("Sanitary line backflow causing foul toilet water backup in ground floor apartments.", "Blocked Drainage & Sewage", "Urgent", "BWSSB Water & Sewerage"),

    # --- Blocked Drainage & Sewage (Kannada) ---
    ("ಒಳಚರಂಡಿ ಬ್ಲಾಕ್ ಆಗಿ ಕೊಳಚೆ ನೀರು ರಸ್ತೆಯ ಮೇಲೆ ಹರಿಯುತ್ತಿದೆ, ವಾಸನೆ ಅಸಹನೀಯವಾಗಿದೆ.", "Blocked Drainage & Sewage", "Urgent", "BWSSB Water & Sewerage"),
    ("ರಾಜಕಾಲುವೆಯಲ್ಲಿ ಹೂಳು ತುಂಬಿದ್ದು ಮಳೆ ನೀರು ಮನೆಗಳಿಗೆ ನುಗ್ಗುತ್ತಿದೆ.", "Blocked Drainage & Sewage", "Urgent", "BWSSB Water & Sewerage"),
    ("ಚರಂಡಿಯ ಮೇಲಿನ ಕಾಂಕ್ರೀಟ್ ಸ್ಲ್ಯಾಬ್ ಮುರಿದು ಬಿದ್ದಿದೆ, ಯಾರಿಗಾದರೂ ಅಪಾಯವಾಗಬಹುದು.", "Blocked Drainage & Sewage", "High", "BWSSB Water & Sewerage"),
    ("ಚರಂಡಿ ನೀರು ನಿಂತು ಸೊಳ್ಳೆಗಳ ಕಾಟ ಹೆಚ್ಚಾಗಿದ್ದು ಡೆಂಗ್ಯೂ ಜ್ವರ ಹರಡುವ ಭೀತಿ ಇದೆ.", "Blocked Drainage & Sewage", "High", "BWSSB Water & Sewerage"),
    ("ಮ್ಯಾನ್‌ಹೋಲ್ ಉಕ್ಕಿ ಹರಿಯುತ್ತಿದ್ದು ಕೊಳಚೆ ನೀರು ಅಂಗಡಿಗಳ ಮುಂದೆ ನಿಂತಿದೆ.", "Blocked Drainage & Sewage", "Urgent", "BWSSB Water & Sewerage"),
    ("ಬದಿಯ ಚರಂಡಿ ಹೂಳೆತ್ತುವ ಕೆಲಸ ಆಗಿಲ್ಲ, ದುರ್ನಾತ ಬರುತ್ತಿದೆ.", "Blocked Drainage & Sewage", "Medium", "BWSSB Water & Sewerage"),
    ("ಚರಂಡಿ ಮುಚ್ಚಳ ತೆರೆದಿದ್ದು ವಾಹನ ಸಂಚಾರಕ್ಕೆ ಅಡ್ಡಿಯಾಗಿದೆ.", "Blocked Drainage & Sewage", "Medium", "BWSSB Water & Sewerage"),

    # --- Water Leakage & Supply (English) ---
    ("Major drinking water pipeline burst on Sarjapur road, thousands of liters of clean water gushing onto road.", "Water Leakage & Supply", "Urgent", "BWSSB Water & Sewerage"),
    ("Underground Cauvery water supply line leaking near meter valve, road eroded and water wasted.", "Water Leakage & Supply", "High", "BWSSB Water & Sewerage"),
    ("No Cauvery water supply in Sector 2 for the last 6 days without prior notice.", "Water Leakage & Supply", "High", "BWSSB Water & Sewerage"),
    ("Contaminated dirty brown muddy water flowing from municipal drinking water tap.", "Water Leakage & Supply", "Urgent", "BWSSB Water & Sewerage"),
    ("Public water standpost valve broken, continuous leakage flooding adjacent bus stand.", "Water Leakage & Supply", "Medium", "BWSSB Water & Sewerage"),
    ("Extremely low water pressure in drinking water pipeline, 2nd floor tanks not filling.", "Water Leakage & Supply", "Low", "BWSSB Water & Sewerage"),
    ("Air lock in municipal pipe line causing sputtering and zero water delivery during supply hours.", "Water Leakage & Supply", "Medium", "BWSSB Water & Sewerage"),
    ("Drinking water pipe damaged during gas pipeline trench excavation work.", "Water Leakage & Supply", "Urgent", "BWSSB Water & Sewerage"),
    ("Water tanker mafia damaging municipal supply air valve to steal drinking water.", "Water Leakage & Supply", "High", "BWSSB Water & Sewerage"),

    # --- Water Leakage & Supply (Kannada) ---
    ("ಕಾವೇರಿ ಕುಡಿಯುವ ನೀರಿನ ಮುಖ್ಯ ಪೈಪ್ ಒಡೆದು ರಸ್ತೆಯಲ್ಲಿ ಸಾವಿರಾರು ಲೀಟರ್ ನೀರು ಪೋಲಾಗುತ್ತಿದೆ.", "Water Leakage & Supply", "Urgent", "BWSSB Water & Sewerage"),
    ("ನಳದಲ್ಲಿ ಕಲುಷಿತ ಕೊಳಚೆ ಮಿಶ್ರಿತ ನೀರು ಬರುತ್ತಿದೆ, ಕುಡಿಯಲು ಸಾಧ್ಯವಿಲ್ಲ ರೋಗದ ಭೀತಿ ಇದೆ.", "Water Leakage & Supply", "Urgent", "BWSSB Water & Sewerage"),
    ("ಕಳೆದ 5 ದಿನಗಳಿಂದ ನಮ್ಮ ಬಡಾವಣೆಗೆ ಕುಡಿಯುವ ನೀರು ಬಂದಿಲ್ಲ, ತಕ್ಷಣ ನೀರು ಸರಬರಾಜು ಮಾಡಿ.", "Water Leakage & Supply", "High", "BWSSB Water & Sewerage"),
    ("ಸಾರ್ವಜನಿಕ ನೀರಿನ ನಲ್ಲಿ ಮುರಿದು ನೀರು ನಿರಂತರವಾಗಿ ಸೋರುತ್ತಿದೆ.", "Water Leakage & Supply", "Medium", "BWSSB Water & Sewerage"),
    ("ಕುಡಿಯುವ ನೀರಿನ ಒತ್ತಡ ತುಂಬಾ ಕಡಿಮೆಯಾಗಿದೆ, ನೀರು ಸಿಗುತ್ತಿಲ್ಲ.", "Water Leakage & Supply", "Low", "BWSSB Water & Sewerage"),
    ("ಗ್ಯಾಸ್ ಪೈಪ್ ಅಗೆಯುವಾಗ ನೀರಿನ ಪೈಪ್ ಲೈನ್ ಹಾನಿಗೊಂಡಿದೆ.", "Water Leakage & Supply", "Urgent", "BWSSB Water & Sewerage"),
    ("ವಾಟರ್ ಮೀಟರ್ ಪೈಪ್ ಜಾಯಿಂಟ್ ಬಳಿ ನೀರು ಸೋರಿಕೆಯಾಗುತ್ತಿದೆ.", "Water Leakage & Supply", "Low", "BWSSB Water & Sewerage"),

    # --- Public Health & Sanitation (English) ---
    ("Stagnant water pool near construction site with extensive dengue mosquito larvae breeding.", "Public Health & Sanitation", "Urgent", "BBMP Public Health"),
    ("Fumigation and mosquito fogging not done in ward despite multiple dengue cases reported.", "Public Health & Sanitation", "High", "BBMP Public Health"),
    ("Unlicensed meat shop dumping animal viscera and blood in open street corner.", "Public Health & Sanitation", "Urgent", "BBMP Public Health"),
    ("Stray dog menace near primary school, pack of aggressive dogs chasing children and cyclists.", "Public Health & Sanitation", "High", "BBMP Public Health"),
    ("Public toilet complex locked and unhygienic with broken taps and unbearable stench.", "Public Health & Sanitation", "Medium", "BBMP Public Health"),
    ("Food stall operating in extremely unhygienic condition with flies swarming uncovered food.", "Public Health & Sanitation", "Medium", "BBMP Public Health"),
    ("Overgrown wild bushes and weeds on vacant plot harbouring poisonous snakes and rodents.", "Public Health & Sanitation", "Medium", "BBMP Public Health"),
    ("Illegal dumping of biomedical and hospital waste bags near community dumpster.", "Public Health & Sanitation", "Urgent", "BBMP Public Health"),

    # --- Public Health & Sanitation (Kannada) ---
    ("ಬಡಾವಣೆಯಲ್ಲಿ ಸೊಳ್ಳೆಗಳ ಕಾಟ ಹೆಚ್ಚಾಗಿದ್ದು ಫಾಗಿಂಗ್ (ಹೊಗೆ ಸಿಂಪಡಣೆ) ಮಾಡಿಸಬೇಕು.", "Public Health & Sanitation", "High", "BBMP Public Health"),
    ("ಶಾಲೆಯ ಬಳಿ ಬೀದಿ ನಾಯಿಗಳ ಕಾಟ ಹೆಚ್ಚಾಗಿದೆ, ಮಕ್ಕಳ ಮೇಲೆ ದಾಳಿ ಮಾಡುತ್ತಿವೆ.", "Public Health & Sanitation", "High", "BBMP Public Health"),
    ("ಸಾರ್ವಜನಿಕ ಶೌಚಾಲಯ ನಿರ್ವಹಣೆ ಇಲ್ಲದೆ ಗಬ್ಬು ನಾರುತ್ತಿದೆ, ನೀರಿನ ಸೌಲಭ್ಯವಿಲ್ಲ.", "Public Health & Sanitation", "Medium", "BBMP Public Health"),
    ("ಆಸ್ಪತ್ರೆಯ ವೈದ್ಯಕೀಯ ತ್ಯಾಜ್ಯವನ್ನು ರಸ್ತೆಯ ಬದಿಯಲ್ಲಿ ಎಸೆಯುತ್ತಿದ್ದಾರೆ, ಕಠಿಣ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ.", "Public Health & Sanitation", "Urgent", "BBMP Public Health"),
    ("ತೆರೆದ ಜಾಗದಲ್ಲಿ ಕೊಳಕು ನೀರು ನಿಂತು ಡೆಂಗ್ಯೂ ಹರಡುವ ಅಪಾಯವಿದೆ.", "Public Health & Sanitation", "Urgent", "BBMP Public Health"),
    ("ಮಾಂಸದ ಅಂಗಡಿಯ ತ್ಯಾಜ್ಯವನ್ನು ರಸ್ತೆಯಲ್ಲಿ ಸುರಿಯುತ್ತಿದ್ದಾರೆ.", "Public Health & Sanitation", "Urgent", "BBMP Public Health")
]

# Generate synthetic variations to reach a solid dataset
def expand_dataset(entries, target_count=350):
    prefixes_en = [
        "Urgent attention needed: ", "Complaint regarding ", "Severe civic issue: ", 
        "Reported by residents: ", "Notice to BBMP ward officer: ", "Please inspect: ",
        "Repeated request: ", "Ward notice: ", "Immediate action requested: "
    ]
    suffixes_en = [
        " Kindly take immediate action.", " Located in BBMP ward zone.", " Verified by local RWA.",
        " Causing great inconvenience to residents.", " Posing serious safety hazard.",
        " Requesting prompt resolution.", " Please send inspection team ASAP."
    ]
    prefixes_kn = [
        "ತುರ್ತು ಗಮನ ನೀಡಬೇಕು: ", "ನಾಗರಿಕರ ದೂರು: ", "ವಾರ್ಡ್ ಅಧಿಕಾರಿಗೆ ವಿನಂತಿ: ",
        "ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ: ", "ಮರು ದೂರು: ", "ತಕ್ಷಣ ಕ್ರಮ ಕೈಗೊಳ್ಳಿ: "
    ]
    suffixes_kn = [
        " ದಯವಿಟ್ಟು ಕೂಡಲೇ ಸರಿಪಡಿಸಿ.", " ಸಾರ್ವಜನಿಕರಿಗೆ ತೊಂದರೆಯಾಗುತ್ತಿದೆ.",
        " ಸ್ಥಳೀಯ ನಿವಾಸಿಗಳ ಕೋರಿಕೆ.", " ಅಪಘಾತ ಸಂಭವಿಸುವ ಮುನ್ನ ದುರಸ್ತಿ ಮಾಡಿ."
    ]

    expanded = list(entries)
    while len(expanded) < target_count:
        item = random.choice(entries)
        text, cat, prio, dept = item
        is_kannada = any('\u0c80' <= c <= '\u0cff' for c in text)
        
        if is_kannada:
            p = random.choice(prefixes_kn) if random.random() > 0.5 else ""
            s = random.choice(suffixes_kn) if random.random() > 0.5 else ""
            new_text = f"{p}{text}{s}".strip()
        else:
            p = random.choice(prefixes_en) if random.random() > 0.5 else ""
            s = random.choice(suffixes_en) if random.random() > 0.5 else ""
            new_text = f"{p}{text}{s}".strip()
            
        expanded.append((new_text, cat, prio, dept))
    return expanded

def main():
    os.makedirs("backend/app/ml/data", exist_ok=True)
    out_path = "backend/app/ml/data/bbmp_complaints_dataset.csv"
    data = expand_dataset(DATASET_ENTRIES, target_count=380)
    
    with open(out_path, mode="w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["description", "category", "priority", "department"])
        for row in data:
            writer.writerow(row)
            
    print(f"Generated bilingual dataset with {len(data)} records at {out_path}")

if __name__ == "__main__":
    main()

