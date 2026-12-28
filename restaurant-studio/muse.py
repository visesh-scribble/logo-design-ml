"""
The tools Muse uses to make logos, menu cards and the online menu for an owner, and the messages around them (MCP over HTTP, POST /mcp).

Two versions of the MCP standard are answered, because we don't know which one Muse speaks:
  old: starts with "initialize" (2025-03-26 to 2025-11-25). Batches of messages are not supported.
  new: 2026-07-28, where every request carries its own version details and nothing is remembered in between.

server.py checks the login first and then calls handle(). Rules the tools keep:
  - nothing is made up: no year, slogan, address, price or veg mark the owner didn't give
  - looking is free; only get_design_file uses the free plan, once per design
  - one online menu per account, and one that was made or edited on the website is never touched
  - a mistake changes and saves nothing, and comes back as a message Muse can act on
"""

import base64
import copy
import difflib
import json
import re
import sys
import traceback
from datetime import datetime

import designs
import oauth

NEW = "2026-07-28"
OLD = ["2025-11-25", "2025-06-18", "2025-03-26"]
KEY = "io.modelcontextprotocol/"
SERVER = {"name": "d-menu", "title": "D Menu", "version": "1.0.0"}
INSTRUCTIONS = (
    "D Menu makes logos, printable menu cards and an online menu page for restaurants. Use only details the owner gave: never invent a year, slogan, "
    "address, phone number, price, or whether a dish is vegetarian. Ask for them, or leave them out. Show the owner the picture each tool returns. "
    "For a logo, let the owner choose one of the numbered choices. Call get_design_file only when the owner wants the finished file, "
    "because it uses their free plan. Call put_menu_online only when the owner asks for it, and tell them that anyone can open the page. "
    "Ask before deleting a design.")

MAX_DISHES = 200
DESIGNS = {"noir_gold": "luxe", "chalkboard": "chalkboard", "tv_display": "tv", "minimal_bistro": "editorial"}    # the ones without ready-made claims
STYLES = {"symbol": 0, "initials": 1, "lettering": 2, "symbol_and_name": 3, "emblem": 4, "abstract": 5, "mascot": 6}
STYLE_ORDER = [4, 3, 1, 2, 0, 5, 6]
SYMBOLS = ["chefhat", "leaf", "cutlery", "cloche", "flame", "ramen", "burger", "wheat", "coffee", "pizza"]
COLUMNS = {"luxe": 2, "chalkboard": 2, "tv": 3, "editorial": 1}      # as in the studio (store.js)
DIET = {"veg": ["Veg"], "non_veg": ["Non-Veg"]}
DARK, LIGHT = "#1c1917", "#ffffff"


class Tell(Exception):
    """Something the owner or Muse can put right. The message is shown."""


class Wrong(Exception):
    """A message that doesn't follow the standard."""
    def __init__(self, code, message, status=400, data=None):
        super().__init__(message)
        self.code, self.status, self.data = code, status, data


# ---------- what each tool accepts (shown to Muse, and checked by fit()) ----------
def text(about, most, least=0):
    return {"type": "string", "description": about, "maxLength": most, **({"minLength": least} if least else {})}


def pick(about, options):
    return {"type": "string", "description": about, "enum": list(options)}


def thing(fields, *required):
    return {"type": "object", "properties": fields, "required": list(required), "additionalProperties": False}


def many(about, item, most):
    return {"type": "array", "description": about, "items": item, "minItems": 1, "maxItems": most}


def colour(about):
    return {"type": "string", "description": about + " As #rrggbb: turn a colour name into its code first.", "pattern": "^#[0-9a-fA-F]{6}$"}


DESIGN_ID = text("The design_id from an earlier answer.", 64, 1)
NAME = text("The restaurant's name, spelled as the owner wrote it.", 80, 1)
DISH_NAME = text("Dish name.", 120, 1)
DISH = {
    "price": text("Only the number, such as 120, or 80/150 for half and full. Leave out when the owner didn't say it.", 20),
    "description": text("Short description, only if the owner gave one.", 300),
    "diet": pick("Only if the owner said it or it is certain. Never guess.", DIET)}
LOOK = {
    "tagline": text("The owner's own slogan. Leave out if there is none; empty text removes it.", 100),
    "year": {"type": "integer", "description": "Year the restaurant opened, only if the owner said it. 0 removes it.", "minimum": 0, "maximum": 2999},
    "symbol": pick("Picture used in the logo.", SYMBOLS),
    "main_colour": colour("Main colour."), "background_colour": colour("Background colour."), "text_colour": colour("Text colour.")}
CARD = {
    "design": pick("How the card looks: noir_gold (black and gold), chalkboard, tv_display (for a screen), minimal_bistro (light and simple).", DESIGNS),
    "tagline": LOOK["tagline"],
    "address": text("Address, only if the owner gave it. Empty text removes it.", 200),
    "phone": text("Phone number, only if the owner gave it. Empty text removes it.", 40),
    "opening_hours": text("Opening hours, only if the owner gave them. Empty text removes them.", 80),
    "currency": text("Currency sign in front of prices. ₹ if not given.", 4, 1),
    "logo_design_id": text("design_id of a finished D Menu logo to print on the card. Its name and colours are used too.", 64, 1)}
SECTION = text("The section the dish is in. Needed when the same dish is in more than one.", 80)


def fit(rule, value, where):
    """The value, cleaned, when it fits the rule. Tell explains what doesn't."""
    kind = rule["type"]
    if kind == "string":
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            value = str(value)                       # 20 instead of "20"
        if not isinstance(value, str):
            raise Tell(f"{where} must be text.")
        value = re.sub(r"[\x00-\x1f\x7f]+", " ", value.encode("utf-8", "ignore").decode("utf-8")).strip()
        if len(value) > rule.get("maxLength", 200):
            raise Tell(f"{where} is too long: at most {rule['maxLength']} letters.")
        if len(value) < rule.get("minLength", 0):
            raise Tell(f"{where} is empty.")
        if "enum" in rule and value not in rule["enum"]:
            raise Tell(f"{where} must be one of: {', '.join(rule['enum'])}.")
        if "pattern" in rule and not re.fullmatch(rule["pattern"].strip("^$"), value):
            raise Tell(f"{where} must be a colour code like #16a34a.")
        return value
    if kind == "integer":
        if isinstance(value, bool) or not isinstance(value, int) or not rule["minimum"] <= value <= rule["maximum"]:
            raise Tell(f"{where} must be a whole number from {rule['minimum']} to {rule['maximum']}.")
        return value
    if kind == "boolean":
        if not isinstance(value, bool):
            raise Tell(f"{where} must be true or false.")
        return value
    if kind == "array":
        if not isinstance(value, list) or not rule["minItems"] <= len(value) <= rule["maxItems"]:
            raise Tell(f"{where} must be a list of {rule['minItems']} to {rule['maxItems']}.")
        return [fit(rule["items"], v, f"{where} {n}") for n, v in enumerate(value, 1)]
    if not isinstance(value, dict):
        raise Tell(f"{where} must have named details.")
    inside = where + ": " if where else ""
    for k in value:
        if k not in rule["properties"]:
            raise Tell(f"{inside}{str(k)[:40]} isn't something this tool knows. It knows: {', '.join(rule['properties'])}.")
    for k in rule["required"]:
        if k not in value:
            raise Tell(f"{inside}{k} is missing.")
    return {k: fit(rule["properties"][k], v, inside + k) for k, v in value.items() if v is not None or k in rule["required"]}


# ---------- logos ----------
def contrast(a, b):
    """1 (same) to 21 (black on white), the usual web measure."""
    def light(c):
        parts = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        r, g, b = [p / 12.92 if p <= 0.04045 else ((p + 0.055) / 1.055) ** 2.4 for p in parts]
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    hi, lo = sorted((light(a), light(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def paint(brand, a):
    """Puts the given name, text, symbol and colours into the brand."""
    for arg, key in (("restaurant_name", "name"), ("tagline", "tagline"), ("symbol", "icon"), ("main_colour", "primaryColor"),
                     ("background_colour", "bgColor"), ("text_colour", "accentColor")):
        if arg in a:
            brand[key] = a[arg]
    if "year" in a:
        if a["year"] and not 1700 <= a["year"] <= datetime.now().year:
            raise Tell(f"The year must be from 1700 to {datetime.now().year}, or 0 for no year.")
        brand["estYear"] = f"EST. {a['year']}" if a["year"] else ""
    if "text_colour" not in a and contrast(brand["accentColor"], brand["bgColor"]) < 3:
        brand["accentColor"] = max(DARK, LIGHT, key=lambda c: contrast(c, brand["bgColor"]))
    if min(contrast(brand[k], brand["bgColor"]) for k in ("primaryColor", "accentColor")) < 1.5:
        raise Tell("That would be hard to see: the main or text colour is almost the same as the background. Please choose another colour.")
    return brand


def new_brand(name):
    return {"name": name, "tagline": "", "estYear": "", "icon": "chefhat", "primaryColor": "#c2410c", "bgColor": "#fbf8f1", "accentColor": DARK, "plain": True}


def choices(page):
    """4 logo looks; every page shows new ones until all 35 have been seen."""
    total = len(STYLE_ORDER) * 5
    return [{"style": STYLE_ORDER[k % 7], "variant": k // 7, "seed": 0} for k in ((page * 4 + i) % total for i in range(4))]


def style_name(n):
    return next(k for k, v in STYLES.items() if v == n)


def draw(design_type, data, fmt="png"):
    """The picture shown in the chat."""
    if design_type == "menucard":
        return designs.draw("menucard", {**data, "preview": True}, fmt)
    return designs.draw("logo", data, fmt, size=512) if data["chosen"] else designs.draw("logosheet", data, fmt)


def logo_message(data, start):
    if data["chosen"]:
        return f"{start} Show it to the owner and ask if they want to change anything or get the file."
    return f"{start} Show the picture with the 4 numbered choices and ask the owner which number they like."


def create_logo_options(c, a):
    data = {"brand": paint(new_brand(a["restaurant_name"]), a), "options": choices(0), "page": 0, "chosen": False}
    data["logo"] = data["options"][0]
    return save_new(c, "logo", data, logo_message(data, "Made 4 logo choices."))


def update_logo(c, a):
    d = find(c, a["design_id"], "logo")
    data = d["data"]
    if len(a) == 1:
        raise Tell("Please say what to change: a choice, style, colour, symbol or text.")
    if sum(k in a for k in ("choice", "style")) + bool(a.get("more_choices")) > 1:
        raise Tell("Use only one of choice, style and more_choices at a time.")
    paint(data["brand"], a)
    if "choice" in a:
        data.update(logo=data["options"][a["choice"] - 1], chosen=True)
    elif "style" in a:
        data.update(logo={"style": STYLES[a["style"]], "variant": 0, "seed": 0}, chosen=True)
    elif a.get("more_choices"):
        data["page"] += 1
        data.update(options=choices(data["page"]), chosen=False)
    return save_change(c, d, logo_message(data, "Logo updated."))


# ---------- menu cards ----------
same = str.casefold


def clean_price(price, currency, dish):
    p = price.strip()
    if p.startswith(currency):
        p = p[len(currency):]
    p = re.sub(r"^\s*(₹|rs\.?|inr)\s*|\s*/[-=]$", "", p, flags=re.I).strip()
    number = r"\d[\d,]*(\.\d{1,2})?"
    if p and (not re.fullmatch(rf"{number}(\s*/\s*{number}){{0,3}}", p) or not re.search(r"[1-9]", p)):
        raise Tell(f'The price "{price}" of {dish} isn\'t clear. Please use a number like 120, or 80/150 for half and full.')
    return p


def make_dish(a, currency):
    return {"name": a["name"], "price": clean_price(a.get("price", ""), currency, a["name"]), "description": a.get("description", ""),
            "dietary": DIET.get(a.get("diet"), [])}


def put(section, dish):
    if any(same(d["name"]) == same(dish["name"]) for d in section["items"]):
        raise Tell(f'{dish["name"]} is already in {section["name"]}. The same dish can\'t be there twice.')
    section["items"].append(dish)


def section_called(cats, name):
    found = next((s for s in cats if same(s["name"]) == same(name)), None)
    if not found:
        found = {"name": name, "items": []}
        cats.append(found)
    return found


def find_dish(cats, a):
    """(section, position) of the one dish with this name."""
    rooms = [s for s in cats if not a.get("section") or same(s["name"]) == same(a["section"])]
    hits = [(s, i) for s in rooms for i, d in enumerate(s["items"]) if same(d["name"]) == same(a["name"])]
    if len(hits) == 1:
        return hits[0]
    if hits:
        raise Tell(f'{a["name"]} is in more than one section: {", ".join(s["name"] for s, _ in hits)}. Please say which section.')
    names = {same(d["name"]): d["name"] for s in cats for d in s["items"]}
    near = [names[n] for n in difflib.get_close_matches(same(a["name"]), names, 3)]
    where = f' in the section {a["section"]}' if a.get("section") else ""
    raise Tell(f'There is no dish called {a["name"]}{where}.' + (f" Did you mean: {', '.join(near)}?" if near else ""))


def details(data, a, c):
    """Puts the design, logo, shop details and so on into the card."""
    menu = data["menu"]
    if "logo_design_id" in a:
        logo = find(c, a["logo_design_id"], "logo")["data"]
        if not logo["chosen"]:
            raise Tell("This logo isn't finished: the owner must choose one of the 4 numbered choices first.")
        slogan = logo["brand"]["tagline"] or data["brand"]["tagline"]         # a slogan given for the card isn't lost
        data.update(brand={**logo["brand"], "tagline": slogan}, logo=logo["logo"])
        menu["showLogo"] = True
    for arg, key in (("restaurant_name", "name"), ("tagline", "tagline")):
        if arg in a:
            data["brand"][key] = a[arg]
    if "design" in a:
        menu["template"] = DESIGNS[a["design"]]
    if "currency" in a:
        menu["currency"] = a["currency"]
    for arg, key in (("address", "address"), ("phone", "phone"), ("opening_hours", "hours")):
        if arg in a:
            menu["shop"][key] = a[arg]


def finish_menu(menu):
    """Last checks, and what Muse should know about the dishes."""
    menu["categories"] = [s for s in menu["categories"] if s["items"]]
    dishes = [d for s in menu["categories"] for d in s["items"]]
    if not dishes:
        raise Tell("The menu needs at least one dish.")
    if len(dishes) > MAX_DISHES or len(menu["categories"]) > 40:
        raise Tell(f"A menu card can have at most {MAX_DISHES} dishes and 40 sections.")
    some = lambda lst: ", ".join(lst[:10]) + (f" and {len(lst) - 10} more" if len(lst) > 10 else "")
    unpriced, untagged = [d["name"] for d in dishes if not d["price"]], [d["name"] for d in dishes if not d["dietary"]]
    menu["vegBadges"] = not untagged                # an untagged dish would be drawn as vegetarian
    note = f" No price for: {some(unpriced)}. Ask the owner, don't guess." if unpriced else ""
    if untagged and len(untagged) < len(dishes):
        note += f" Veg marks are hidden, because it isn't known whether these are veg: {some(untagged)}."
    return note


def create_menu_card(c, a):
    if "restaurant_name" not in a and "logo_design_id" not in a:
        raise Tell("restaurant_name is missing.")
    data = {"brand": new_brand(""), "logo": {"style": 4, "variant": 0, "seed": 0},
            "menu": {"template": "luxe", "currency": "₹", "showLogo": False, "categories": [], "shop": {"address": "", "phone": "", "hours": ""}}}
    details(data, a, c)
    menu = data["menu"]
    for s in a["sections"]:
        section = section_called(menu["categories"], s["name"])
        for dish in s["dishes"]:
            put(section, make_dish(dish, menu["currency"]))
    note = finish_menu(menu)
    return save_new(c, "menucard", data, "Made the menu card. Show it to the owner and ask them to check every name and price." + note)


def update_menu_card(c, a):
    d = find(c, a["design_id"], "menucard")
    data, menu = d["data"], d["data"]["menu"]
    if len(a) == 1 or any(not set(x) - {"name", "section"} for x in a.get("change_dishes", [])):
        raise Tell("Please say what to change.")
    details(data, a, c)
    cats = menu["categories"]
    for x in a.get("change_dishes", []):
        section, i = find_dish(cats, x)
        dish = section["items"][i]
        new_name = x.get("new_name", dish["name"])
        if any(same(o["name"]) == same(new_name) for k, o in enumerate(section["items"]) if k != i):
            raise Tell(f'{new_name} is already in {section["name"]}. The same dish can\'t be there twice.')
        dish["name"] = new_name
        if "price" in x:
            dish["price"] = clean_price(x["price"], menu["currency"], new_name)
        if "description" in x:
            dish["description"] = x["description"]
        if "diet" in x:
            dish["dietary"] = DIET[x["diet"]]
        if "new_section" in x:
            del section["items"][i]
            put(section_called(cats, x["new_section"]), dish)
    for x in a.get("remove_dishes", []):
        section, i = find_dish(cats, x)
        del section["items"][i]
    for x in a.get("add_dishes", []):
        put(section_called(cats, x["section"]), make_dish(x, menu["currency"]))
    note = finish_menu(menu)
    if online_url(c, d["id"]):
        note += " The online menu still shows the old version: use put_menu_online if the owner wants it changed too."
    return save_change(c, d, "Menu card updated. Show it to the owner." + note)


# ---------- the online menu ----------
def online_url(c, design_id):
    """The public link of the online menu made from this card, or None."""
    menus = c["online"](c["owner"]) if "online" in c else {}
    return next((f'{c["base"]}/{slug}' for slug, m in menus.items() if m.get("design_id") == design_id), None)


def web_menu(data):
    """A menu card the way the website keeps an online menu. Every field is given, so that "Edit menu" there adds no sample text."""
    menu, logo = data["menu"], data["logo"]
    shop = {k: "" for k in ("address", "phone", "hours", "extra", "mapLink", "coords", "menuLink", "instagram", "facebook", "website", "whatsapp", "orderLink")}
    return {"brand": data["brand"], "selectedLogo": {"kind": "variant", "b": logo["style"], "v": logo["variant"], "seed": logo["seed"]},
            "menu": {"template": menu["template"], "columns": COLUMNS[menu["template"]], "orientation": "portrait", "currency": menu["currency"],
                     "priceStyle": "dots", "colorMode": "template", "customColor": "", "photoStyle": "auto", "headerSubtext": data["brand"]["tagline"],
                     "showLogo": menu["showLogo"], "showVegBadges": menu["vegBadges"], "showDesc": True, "showDietary": True, "showFooter": True,
                     "ordering": False, "shop": {**shop, "locQr": False, "menuQr": False, **menu["shop"]}, "categories": menu["categories"]}}


def put_menu_online(c, a):
    d = find(c, a["design_id"], "menucard")
    data, wanted = web_menu(d["data"]), a.get("link", "")
    live = next((m for m in c["online"](c["owner"]).values() if m.get("design_id") == d["id"]), None)
    if live:                                        # dishes the owner switched off for today stay off
        off = {(same(s["name"]), same(i["name"])) for s in live["menu"]["categories"] for i in s["items"] if i.get("available") is False}
        for s in data["menu"]["categories"]:
            for i in s["items"]:
                if (same(s["name"]), same(i["name"])) in off:
                    i["available"] = False
    elif not re.search(r"[a-zA-Z0-9]", wanted or data["brand"]["name"]):
        raise Tell("The link needs English letters or numbers. Ask the owner which link they would like, and give it as link.")
    if wanted:
        data["link"] = wanted
    _, res = c["publish"](c["owner"], data, d["id"])
    if res.get("one_menu"):
        raise Tell(f'This account already has its online menu ({res["menu"]}), and an account can have only one. It was made or changed on the D Menu website, '
                   "or comes from another menu card. Nothing was changed. The owner can change it on the D Menu website.")
    if res.get("premium_required"):
        raise Tell(f'On the free plan an online menu can have up to {res["limit"]} dishes. This one has {res["dishes"]}, so it wasn\'t put online.')
    if res.get("link_taken"):
        raise Tell(f'The link {res["link"]} is already used by another menu. {res["suggestion"]} is free: ask the owner if they like it, or want another.')
    url = f'{c["base"]}/{res["slug"]}'
    message = (f"The online menu is updated: {url} (the link stayed the same)." if live else
               f"The menu is online: {url}. The link stays the same when the menu changes.")
    message += " Anyone can open this page. Customers can read the menu there, but not order."
    link = {"type": "resource_link", "uri": url, "name": data["brand"]["name"], "mimeType": "text/html"}
    return answer(message, {"design_id": d["id"], "name": data["brand"]["name"], "url": url}, link=link if c["version"] != "2025-03-26" else None)


# ---------- both ----------
def find(c, design_id, kind=None):
    d = c["store"].get_design(design_id, c["owner"]["id"])
    if not d:
        raise Tell("I can't find that design. Use list_my_designs to see the saved ones.")
    if kind and d["type"] != kind:
        raise Tell("That design is a " + ("menu card, not a logo." if kind == "logo" else "logo, not a menu card."))
    return d


def about(d, full=False):
    """What Muse gets to know about a saved design."""
    data, brand = d["data"], d["data"]["brand"]
    out = {"design_id": d["id"], "type": "logo" if d["type"] == "logo" else "menu_card", "name": brand["name"]}
    if d["type"] == "logo":
        out["chosen"] = data["chosen"]
        if data["chosen"]:
            out["style"] = style_name(data["logo"]["style"])
        else:
            out["choices"] = [{"choice": n, "style": style_name(o["style"])} for n, o in enumerate(data["options"], 1)]
        more = {"tagline": brand["tagline"], "year": int(brand["estYear"][-4:] or 0), "symbol": brand["icon"], "main_colour": brand["primaryColor"],
                "background_colour": brand["bgColor"], "text_colour": brand["accentColor"]}
    else:
        menu = data["menu"]
        out["design"] = next(k for k, v in DESIGNS.items() if v == menu["template"])
        out["dish_count"] = sum(len(s["items"]) for s in menu["categories"])
        more = {"tagline": brand["tagline"], "address": menu["shop"]["address"], "phone": menu["shop"]["phone"],
                "opening_hours": menu["shop"]["hours"], "currency": menu["currency"]}
        if full:
            diet = {"Veg": "veg", "Non-Veg": "non_veg"}
            out["sections"] = [{"name": s["name"], "dishes": [
                {k: v for k, v in (("name", i["name"]), ("price", i["price"]), ("description", i["description"]),
                                   ("diet", diet.get((i["dietary"] or [""])[0]))) if v} for i in s["items"]]} for s in menu["categories"]]
    if full:
        out.update({k: v for k, v in more.items() if v})
    return out


def answer(message, facts, picture=None, mime="image/png", link=None):
    # The facts are in the text as well, for apps that don't read structuredContent
    content = [{"type": "text", "text": message + "\n" + json.dumps(facts, ensure_ascii=False)}]
    if picture:
        content.append({"type": "image", "data": base64.b64encode(picture).decode("ascii"), "mimeType": mime})
    if link:
        content.append(link)
    return {"content": content, "structuredContent": facts, "isError": False}


def save_new(c, kind, data, message):
    picture = draw(kind, data)                      # first: what can't be drawn isn't saved
    try:
        d = c["store"].create_design(c["owner"]["id"], kind, data)
    except ValueError as e:
        raise Tell(str(e))
    return answer(message, about(d), picture)


def save_change(c, d, message):
    picture = draw(d["type"], d["data"])
    d = c["store"].update_design(d["id"], c["owner"]["id"], d["data"])
    if not d:
        raise Tell("I can't find that design. It may have just been deleted.")
    return answer(message, about(d), picture)


def get_design_file(c, a):
    d = find(c, a["design_id"])
    kind, data, fmt = d["type"], d["data"], a.get("format", "png")
    if kind == "logo" and not data["chosen"]:
        raise Tell("The owner must choose one of the 4 numbered choices first. Use update_logo with their choice.")

    def claim(**how):
        no = c["claim"](c["owner"], kind, data["brand"]["name"], d["id"], **how)
        if no:
            raise Tell(no["error"] + " They have all been used, so this new one can't be downloaded. "
                                     "It stays saved, and designs downloaded before can still be downloaded again.")
    claim(check_only=True)
    content = designs.draw(kind, data, fmt, size=2048 if kind == "logo" else None)
    claim()
    url = c["base"] + designs.save_file(d, content, fmt)
    facts = {**about(d), "format": fmt, "url": url, "link_works_for_minutes": designs.KEEP_SECONDS // 60}
    message = f"The {fmt.upper()} is ready: {url} (the link works for 1 hour; anyone who has it can open the file)."
    left = c["left"](c["owner"], kind)
    if left is not None:
        facts["free_downloads_left"] = left
        message += f" New {'logos' if kind == 'logo' else 'menu cards'} left in the free plan: {left}. Downloading this one again is free."
    link = {"type": "resource_link", "uri": url, "name": f"{data['brand']['name']}.{fmt}", "mimeType": designs.FORMATS[fmt]}
    return answer(message, facts, link=link if c["version"] != "2025-03-26" else None)       # that version has no links


def list_my_designs(c, a):
    def online(d):
        url = online_url(c, d["id"])
        return {"online_url": url} if url else {}
    if "design_id" in a:
        d = find(c, a["design_id"])
        facts = {**about(d, True), **online(d)}
        try:
            return answer("Here is the saved design.", facts, draw(d["type"], d["data"]))
        except designs.DrawingDown:
            return answer("Here are the details. The picture can't be shown right now.", facts)
    mine = [{**about(d), **online(d), "changed": d["updated_at"]} for d in c["store"].list_designs(c["owner"]["id"])]
    return answer(f"Saved designs: {len(mine)}.", {"designs": mine})


def delete_design(c, a):
    d = find(c, a["design_id"])
    url = online_url(c, d["id"])
    c["store"].delete_design(d["id"], c["owner"]["id"])
    designs.delete_files(d["id"])
    note = f" The online menu made from it is still online at {url}. From now on it can only be changed on the D Menu website." if url else ""
    return answer("The design and its download links are deleted." + note, {"design_id": d["id"], "deleted": True})


def tool(run, title, about_it, schema, reads=False, destroys=False, repeatable=False, public=False):
    return run, {"name": run.__name__, "title": title, "description": about_it, "inputSchema": schema,
                 "annotations": {"title": title, "readOnlyHint": reads, "destructiveHint": destroys, "idempotentHint": reads or repeatable, "openWorldHint": public}}


TOOLS = {run.__name__: (run, card) for run, card in (
    tool(create_logo_options, "Make logo choices",
         "Makes a new restaurant logo and returns one picture with 4 numbered choices. The logo is saved in the owner's D Menu account. Free.",
         thing({"restaurant_name": NAME, **LOOK}, "restaurant_name")),
    tool(update_logo, "Choose or change a logo",
         "Picks one of the 4 numbered choices, or changes the style, colours, symbol or text of a saved logo, and returns the new picture. Free.",
         thing({"design_id": DESIGN_ID, "choice": {"type": "integer", "description": "The number the owner chose.", "minimum": 1, "maximum": 4},
                "more_choices": {"type": "boolean", "description": "true shows 4 new choices."},
                "style": pick("Switch straight to this kind of logo.", STYLES), "restaurant_name": NAME, **LOOK}, "design_id"), destroys=True),
    tool(create_menu_card, "Make a menu card",
         "Makes a printable menu card from the owner's dishes and returns a picture of it. It is saved in the owner's D Menu account. Free. "
         "Needs restaurant_name or logo_design_id.",
         thing({"restaurant_name": NAME, "sections": many("The menu, in the owner's order.", thing({
             "name": text("Section name, such as Drinks.", 80, 1),
             "dishes": many("The dishes in this section.", thing({"name": DISH_NAME, **DISH}, "name"), MAX_DISHES)}, "name", "dishes"), 40), **CARD}, "sections")),
    tool(update_menu_card, "Change a menu card",
         "Adds, changes or removes dishes on a saved menu card, or changes its design or details, and returns the new picture. Anything not mentioned stays. Free.",
         thing({"design_id": DESIGN_ID,
                "add_dishes": many("New dishes. A new section is made if it doesn't exist yet.",
                                   thing({"section": text("Section to add it to.", 80, 1), "name": DISH_NAME, **DISH}, "section", "name"), MAX_DISHES),
                "change_dishes": many("Dishes to change. Only the given details change.", thing({
                    "name": text("Present name of the dish.", 120, 1), "section": SECTION, "new_name": text("New name.", 120, 1),
                    "new_section": text("Section to move it to.", 80, 1), **DISH}, "name"), MAX_DISHES),
                "remove_dishes": many("Dishes to take off the card.", thing({"name": DISH_NAME, "section": SECTION}, "name"), MAX_DISHES),
                "restaurant_name": NAME, **CARD}, "design_id"), destroys=True),
    tool(put_menu_online, "Put the menu online",
         "Puts a saved menu card online as a public web page for phones and returns its link, or updates that page after the card has changed. Anyone can open "
         "the page; customers can read the menu but not order. An account has one online menu, with up to 20 dishes on the free plan. "
         "Use it only when the owner asks for it.",
         thing({"design_id": DESIGN_ID,
                "link": text("Last part of the link, such as rajus-hotel, only if the owner chose one. Made from the restaurant's name if not given. "
                             "The link of a menu that is already online never changes.", 60, 1)}, "design_id"), destroys=True, repeatable=True, public=True),
    tool(get_design_file, "Get the finished file",
         "Gives a private link, valid for 1 hour, to the finished logo or menu card as PNG, JPG or PDF. On the free plan each new design uses one of "
         "3 free logos or 3 free menu cards; the same design again is free. Use it only when the owner wants the file.",
         thing({"design_id": DESIGN_ID, "format": pick("png if not given. pdf is best for printing.", designs.FORMATS)}, "design_id")),
    tool(list_my_designs, "See saved designs",
         "Lists the owner's saved logos and menu cards. With a design_id it shows that design's picture and all its details. online_url is the link of a card that is online.",
         thing({"design_id": DESIGN_ID}), reads=True),
    tool(delete_design, "Delete a design",
         "Deletes a saved logo or menu card and its download links for good. Ask the owner first. An online menu made from the card stays online. It does not give back a free download.",
         thing({"design_id": DESIGN_ID}, "design_id"), destroys=True, repeatable=True))}


def call_tool(c, params):
    name, args = params.get("name"), params.get("arguments", {})
    if not isinstance(name, str) or name not in TOOLS:
        raise Wrong(-32602, "Unknown tool", 200)
    if not isinstance(args, dict):
        raise Wrong(-32602, "arguments must be an object", 200)
    run, card = TOOLS[name]
    if not card["annotations"]["readOnlyHint"] and oauth.WRITE not in c["scope"].split():
        raise oauth.NotAllowed('This connection is view-only. Connect D Menu again and choose "Make and change designs, and put your menu online".')
    try:
        return run(c, fit(card["inputSchema"], args, ""))
    except (Tell, designs.BadDesign, designs.DrawingDown) as e:
        message = str(e)
    except Exception:
        print(f" Muse tool {name} failed:\n{traceback.format_exc()}", file=sys.stderr, flush=True)
        message = "Something went wrong in D Menu. Please try again in a few minutes."
    return {"content": [{"type": "text", "text": message}], "isError": True}


# ---------- messages ----------
def unwrap(name):
    """A header value; names that aren't plain letters arrive as =?base64?...?="""
    m = re.fullmatch(r"=\?base64\?(.*)\?=", name or "")
    try:
        return base64.b64decode(m.group(1), validate=True).decode("utf-8") if m else name
    except ValueError:
        return None


def check_new(method, params, meta, headers):
    version = meta.get(KEY + "protocolVersion")
    if not isinstance(version, str):
        raise Wrong(-32602, f"_meta needs {KEY}protocolVersion")
    if headers.get("MCP-Protocol-Version") != version:
        raise Wrong(-32020, "The MCP-Protocol-Version header is missing or doesn't match")
    if version != NEW:
        raise Wrong(-32022, "Unsupported protocol version", data={"supported": [NEW] + OLD, "requested": version})
    if not isinstance(meta.get(KEY + "clientCapabilities"), dict):
        raise Wrong(-32602, f"_meta needs {KEY}clientCapabilities")
    if headers.get("Mcp-Method") != method:
        raise Wrong(-32020, "The Mcp-Method header is missing or doesn't match")
    if method == "tools/call" and unwrap(headers.get("Mcp-Name")) != params.get("name"):
        raise Wrong(-32020, "The Mcp-Name header is missing or doesn't match")


def respond(c, method, params, headers):
    meta = params.get("_meta") if isinstance(params.get("_meta"), dict) else {}
    header = headers.get("MCP-Protocol-Version")
    cards = [copy.deepcopy(card) for _, card in TOOLS.values()]
    if KEY + "protocolVersion" in meta or method == "server/discover" or (header and header not in OLD):
        check_new(method, params, meta, headers)
        c["version"] = NEW
        if method == "server/discover":
            out = {"supportedVersions": [NEW], "capabilities": {"tools": {}}, "instructions": INSTRUCTIONS, "ttlMs": 3600000, "cacheScope": "private"}
        elif method == "tools/list":
            out = {"tools": cards, "ttlMs": 3600000, "cacheScope": "private"}
        elif method == "tools/call":
            out = call_tool(c, params)
        else:
            raise Wrong(-32601, "Method not found", 404)
        return {"resultType": "complete", **out, "_meta": {KEY + "serverInfo": SERVER}}
    c["version"] = header or OLD[-1]                # versions before 2025-06-18 don't send the header
    if method == "initialize":
        asked = params.get("protocolVersion")
        return {"protocolVersion": asked if asked in OLD else OLD[0], "capabilities": {"tools": {}}, "serverInfo": SERVER, "instructions": INSTRUCTIONS}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": cards}
    if method == "tools/call":
        return call_tool(c, params)
    raise Wrong(-32601, "Method not found", 200)


def handle(raw, headers, c):
    """(HTTP status, answer or None) for one message. c: store, owner, scope, base (our address), claim and left (the free plan).
    oauth.NotAllowed when a view-only connection tries to change something."""
    number = None
    try:
        try:
            msg = json.loads(raw)
        except (ValueError, RecursionError):
            raise Wrong(-32700, "This isn't valid JSON")
        if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
            raise Wrong(-32600, "One JSON-RPC 2.0 message is needed")
        if "method" not in msg and ("result" in msg or "error" in msg):
            return 202, None                        # an answer to something we never ask
        method, params = msg.get("method"), msg.get("params", {})
        if not isinstance(method, str) or not isinstance(params, dict):
            raise Wrong(-32600, "Invalid request")
        if "id" not in msg:
            return 202, None                        # a notification: nothing to do
        if isinstance(msg["id"], bool) or not isinstance(msg["id"], (str, int)):
            raise Wrong(-32600, "id must be text or a whole number")
        number = msg["id"]
        return 200, {"jsonrpc": "2.0", "id": number, "result": respond(c, method, params, headers)}
    except Wrong as e:
        error = {"code": e.code, "message": str(e), **({"data": e.data} if e.data else {})}
        return e.status, {"jsonrpc": "2.0", **({"id": number} if number is not None else {}), "error": error}
