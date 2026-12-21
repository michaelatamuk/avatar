"""Fridge-to-dinner helper: suggest simple recipes from ingredients you already have.

This is a deterministic local recipe helper built from on-device templates, not a chef LLM.
An optional photo can be described by the local vision worker to extract visible ingredients;
when that worker is absent, the photo is not guessed at and the text ingredients are used.
No cloud service is called.
"""

from __future__ import annotations

import re
from typing import Any

from avatar.config import Settings

LABEL = "Local fridge helper (recipe templates)"
NOTE = (
    "Recipes are built locally from simple built-in templates, not a chef or nutritionist model. "
    "Optional photo ingredients come only from the local vision worker when available; no cloud call."
)

ALIASES: dict[str, tuple[str, ...]] = {
    "egg": ("egg", "eggs", "яйцо", "яйца", "яиц"),
    "rice": ("rice", "рис"),
    "pasta": ("pasta", "spaghetti", "noodles", "макарон", "паста", "спагетти", "лапша"),
    "bread": ("bread", "toast", "хлеб", "тост", "булк"),
    "cheese": ("cheese", "сыр", "моцарелл"),
    "milk": ("milk", "молоко", "сливк"),
    "butter": ("butter", "масло сливоч", "сливочное масло"),
    "oil": ("oil", "растительное масло", "оливковое масло", "масло"),
    "chicken": ("chicken", "курица", "куриц", "куриное"),
    "meat": ("meat", "beef", "pork", "мясо", "говядина", "свинина", "фарш"),
    "fish": ("fish", "tuna", "рыба", "тунец", "лосось"),
    "potato": ("potato", "potatoes", "картош", "картофел"),
    "tomato": ("tomato", "tomatoes", "помидор", "томат"),
    "onion": ("onion", "лук", "луковиц"),
    "garlic": ("garlic", "чеснок"),
    "carrot": ("carrot", "морков"),
    "cucumber": ("cucumber", "огурец", "огурц"),
    "pepper": ("pepper", "bell pepper", "перец", "болгар"),
    "mushroom": ("mushroom", "mushrooms", "гриб", "шампиньон"),
    "beans": ("beans", "lentils", "фасол", "бобы", "чечевиц"),
    "yogurt": ("yogurt", "yoghurt", "sour cream", "йогурт", "сметан", "кефир"),
    "banana": ("banana", "банан"),
    "apple": ("apple", "яблоко", "яблок"),
    "berries": ("berries", "berry", "ягод", "клубник", "черник"),
    "flour": ("flour", "мука"),
    "sugar": ("sugar", "сахар", "мёд", "мед"),
    "oats": ("oats", "oatmeal", "овсян", "геркулес"),
    "cabbage": ("cabbage", "капуст"),
    "zucchini": ("zucchini", "courgette", "кабачок", "кабачк"),
    "canned": ("canned", "tin", "консерв", "банка"),
}

RECIPES: list[dict[str, Any]] = [
    {
        "id": "scrambled-eggs",
        "title": "Soft scrambled eggs",
        "minutes": 10,
        "ingredients": ["egg", "butter", "milk", "cheese"],
        "optional": ["milk"],
        "steps": [
            "Beat the eggs with a splash of milk and a pinch of salt.",
            "Melt butter in a pan over low heat, add the eggs.",
            "Stir gently until just set; fold in cheese if you have it.",
        ],
    },
    {
        "id": "fried-rice",
        "title": "Fried rice with egg",
        "minutes": 20,
        "ingredients": ["rice", "egg", "onion", "carrot", "oil", "soy"],
        "optional": ["carrot", "onion", "pepper"],
        "steps": [
            "Chop onion and carrot; fry in oil for 3–4 minutes.",
            "Push vegetables aside, scramble the egg, then add cooked rice.",
            "Stir-fry 5 minutes and season with soy sauce or salt.",
        ],
    },
    {
        "id": "pasta-tomato",
        "title": "Pasta with quick tomato sauce",
        "minutes": 20,
        "ingredients": ["pasta", "tomato", "garlic", "oil", "cheese"],
        "optional": ["garlic", "cheese", "onion"],
        "steps": [
            "Boil pasta in salted water until tender.",
            "Warm chopped tomato with garlic in oil for 5 minutes.",
            "Toss pasta with the sauce and top with cheese.",
        ],
    },
    {
        "id": "potato-pan",
        "title": "Crispy pan potatoes",
        "minutes": 25,
        "ingredients": ["potato", "oil", "onion", "egg"],
        "optional": ["onion", "egg", "garlic"],
        "steps": [
            "Cut potatoes into small cubes and pat dry.",
            "Fry in oil over medium heat for 15–18 minutes, turning often.",
            "Add onion for the last 5 minutes; season well.",
        ],
    },
    {
        "id": "chicken-rice",
        "title": "One-pan chicken and rice",
        "minutes": 30,
        "ingredients": ["chicken", "rice", "onion", "carrot", "oil"],
        "optional": ["carrot", "pepper", "garlic"],
        "steps": [
            "Cut chicken into pieces and brown in a pan with oil.",
            "Add chopped onion and carrot, cook 3 minutes.",
            "Add rice and twice as much water; cover and simmer 18 minutes.",
        ],
    },
    {
        "id": "veg-soup",
        "title": "Simple vegetable soup",
        "minutes": 30,
        "ingredients": ["potato", "carrot", "onion", "cabbage", "tomato", "oil"],
        "optional": ["cabbage", "tomato", "pepper"],
        "steps": [
            "Chop vegetables into bite-sized pieces.",
            "Boil potatoes and carrot in water for 10 minutes.",
            "Fry onion and cabbage briefly, add to the pot and simmer 10 minutes.",
        ],
    },
    {
        "id": "cheese-toast",
        "title": "Hot cheese toast",
        "minutes": 8,
        "ingredients": ["bread", "cheese", "butter", "tomato"],
        "optional": ["tomato", "butter", "garlic"],
        "steps": [
            "Toast bread until lightly golden.",
            "Top with cheese and sliced tomato.",
            "Return to the pan or oven until the cheese melts.",
        ],
    },
    {
        "id": "omelette-veg",
        "title": "Vegetable omelette",
        "minutes": 12,
        "ingredients": ["egg", "tomato", "pepper", "onion", "oil", "cheese"],
        "optional": ["pepper", "tomato", "cheese", "mushroom"],
        "steps": [
            "Fry chopped vegetables in oil for 3 minutes.",
            "Pour in beaten eggs and cook covered on low heat.",
            "Fold and serve with cheese if you like.",
        ],
    },
    {
        "id": "pancakes",
        "title": "Thin breakfast pancakes",
        "minutes": 20,
        "ingredients": ["flour", "egg", "milk", "sugar", "oil"],
        "optional": ["sugar", "butter"],
        "steps": [
            "Whisk flour, egg, milk and a little sugar into a thin batter.",
            "Heat a lightly oiled pan and pour a thin layer.",
            "Cook about 1 minute per side; stack and serve.",
        ],
    },
    {
        "id": "oat-bowl",
        "title": "Warm oats with fruit",
        "minutes": 8,
        "ingredients": ["oats", "milk", "banana", "apple", "berries", "yogurt"],
        "optional": ["banana", "apple", "berries", "yogurt", "sugar"],
        "steps": [
            "Simmer oats with milk for 4–5 minutes.",
            "Slice fruit or berries and stir half into the oats.",
            "Top with yogurt or a little sugar if desired.",
        ],
    },
    {
        "id": "tuna-pasta",
        "title": "Tuna pasta salad",
        "minutes": 15,
        "ingredients": ["pasta", "fish", "tomato", "cucumber", "oil"],
        "optional": ["cucumber", "tomato", "onion"],
        "steps": [
            "Cook pasta and let it cool slightly.",
            "Flake tuna and chop vegetables.",
            "Mix everything with oil, salt and pepper.",
        ],
    },
    {
        "id": "bean-stew",
        "title": "Quick bean stew",
        "minutes": 20,
        "ingredients": ["beans", "tomato", "onion", "garlic", "oil", "pepper"],
        "optional": ["pepper", "carrot", "canned"],
        "steps": [
            "Fry onion and garlic in oil for 3 minutes.",
            "Add chopped tomato and drained beans.",
            "Simmer 10–12 minutes and season to taste.",
        ],
    },
    {
        "id": "smoothie",
        "title": "Fruit and yogurt smoothie",
        "minutes": 5,
        "ingredients": ["banana", "berries", "yogurt", "milk", "apple"],
        "optional": ["berries", "milk", "oats"],
        "steps": [
            "Add fruit, yogurt and milk to a blender or mash finely.",
            "Blend until smooth; add oats if you want it thicker.",
            "Serve cold.",
        ],
    },
    {
        "id": "mushroom-pasta",
        "title": "Mushroom pasta",
        "minutes": 25,
        "ingredients": ["pasta", "mushroom", "onion", "butter", "cheese"],
        "optional": ["onion", "cheese", "garlic", "milk"],
        "steps": [
            "Cook pasta until al dente.",
            "Fry sliced mushrooms with onion in butter until golden.",
            "Toss with pasta and a splash of milk or cheese.",
        ],
    },
]


def info() -> dict[str, Any]:
    return {
        "label": LABEL,
        "local_only": True,
        "worker_required": False,
        "recipe_count": len(RECIPES),
        "note": NOTE,
    }


def _canonical_ingredients(text: str) -> list[str]:
    lowered = str(text or "").lower()
    found: list[str] = []
    for canonical, aliases in ALIASES.items():
        if any(alias in lowered for alias in aliases):
            found.append(canonical)
    return found


def _photo_ingredients(settings: Settings, photo_bytes: bytes) -> tuple[str, str]:
    from avatar.services.local_worker import worker_base_url, worker_capability, worker_headers

    worker = worker_capability(settings, "vision")
    base_url = worker_base_url(settings)
    if not worker.get("worker_available") or not base_url:
        return "", "Photo was not analyzed because the local vision worker is unavailable; using the text ingredients instead."
    import httpx

    try:
        with httpx.Client(timeout=float(settings.worker_timeout_seconds)) as client:
            response = client.post(
                f"{base_url}/v1/vision",
                data={"question": "List visible edible ingredients in this fridge or food photo as short comma-separated words, no explanation."},
                files={"image": ("fridge.png", photo_bytes, "image/png")},
                headers=worker_headers(settings),
            )
    except Exception:
        return "", "Photo analysis failed on the local vision worker; using the text ingredients instead."
    if response.status_code != 200:
        return "", "Local vision worker could not analyze the photo; using the text ingredients instead."
    try:
        body = response.json()
    except ValueError:
        body = {}
    answer = str(body.get("text") or "").strip() if isinstance(body, dict) else ""
    if not answer:
        return "", "Local vision worker returned no ingredient list; using the text ingredients instead."
    return answer, "Photo ingredients were read locally by the worker vision model."


def suggest(
    settings: Settings,
    *,
    ingredients: str = "",
    dislikes: str = "",
    max_minutes: int = 30,
    servings: int = 2,
    photo_bytes: bytes | None = None,
) -> dict[str, Any]:
    text = str(ingredients or "").strip()
    photo_note = ""
    detected_from_photo = ""
    if photo_bytes:
        detected_from_photo, photo_note = _photo_ingredients(settings, photo_bytes)
        if detected_from_photo:
            text = f"{text}, {detected_from_photo}".strip(", ")
    have = _canonical_ingredients(text)
    if not have and not text:
        raise ValueError("Tell me at least one ingredient you have, or upload a fridge photo")
    # Unknown words are kept as raw tokens so templates still mention them in the note.
    raw_tokens = [token.strip() for token in re.split(r"[,;\n]+", text) if token.strip()] if not have and text else []
    dislikes_lower = str(dislikes or "").lower()
    banned = set(_canonical_ingredients(dislikes)) if dislikes_lower else set()
    for canonical, aliases in ALIASES.items():
        if any(alias in dislikes_lower for alias in aliases):
            banned.add(canonical)
    limit = max(5, min(180, int(max_minutes or 30)))
    portions = max(1, min(12, int(servings or 2)))
    have_set = set(have)
    candidates: list[dict[str, Any]] = []
    for recipe in RECIPES:
        required = list(recipe["ingredients"])
        optional = list(recipe.get("optional") or [])
        if banned & (set(required) | set(optional)):
            continue
        if int(recipe["minutes"]) > limit:
            continue
        used = [item for item in required + optional if item in have_set]
        missing = [item for item in required if item not in have_set]
        optional_used = [item for item in optional if item in have_set]
        # Prefer recipes that use more of what the user has and need fewer extra items.
        score = len(optional_used) * 1.5 - len(missing) * 2.0 - (int(recipe["minutes"]) / 100.0)
        candidates.append(
            {
                "id": recipe["id"],
                "title": recipe["title"],
                "minutes": int(recipe["minutes"]),
                "servings": portions,
                "used_ingredients": used,
                "missing_ingredients": missing,
                "steps": list(recipe["steps"]),
                "label": "Template recipe suggestion",
                "score": score,
            }
        )
    candidates.sort(key=lambda item: (-item["score"], item["minutes"]))
    if not candidates:
        # Relax the time limit so the user still gets ideas, clearly marked.
        for recipe in RECIPES:
            required = list(recipe["ingredients"])
            optional = list(recipe.get("optional") or [])
            if banned & (set(required) | set(optional)):
                continue
            used = [item for item in required + optional if item in have_set]
            missing = [item for item in required if item not in have_set]
            candidates.append(
                {
                    "id": recipe["id"],
                    "title": recipe["title"],
                    "minutes": int(recipe["minutes"]),
                    "servings": portions,
                    "used_ingredients": used,
                    "missing_ingredients": missing,
                    "steps": list(recipe["steps"]),
                    "label": "Template recipe suggestion (over your time limit)",
                }
            )
        candidates.sort(key=lambda item: (len(item["missing_ingredients"]), item["minutes"]))
    recipes = candidates[:3]
    if not recipes:
        raise ValueError("No recipes match those dislikes; try removing one disliked ingredient")
    return {
        "label": LABEL,
        "local_only": True,
        "ingredients": have,
        "unknown_ingredient_text": ", ".join(raw_tokens),
        "photo_note": photo_note,
        "photo_ingredients": detected_from_photo,
        "dislikes": sorted(banned),
        "max_minutes": limit,
        "servings": portions,
        "recipes": recipes,
        "note": NOTE,
    }
