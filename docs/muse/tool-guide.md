# D Menu tools for Muse

D Menu has 8 tools. They make logos, printable menu cards and an online menu page, and save them in the owner's D Menu account. They work only with that owner's own designs.

| Tool | Class | Permission | What it does |
|---|---|---|---|
| [`create_logo_options`](#create_logo_options) | Write | `designs.write` | Make logo choices |
| [`update_logo`](#update_logo) | Write | `designs.write` | Choose or change a logo |
| [`create_menu_card`](#create_menu_card) | Write | `designs.write` | Make a menu card |
| [`update_menu_card`](#update_menu_card) | Write | `designs.write` | Change a menu card |
| [`put_menu_online`](#put_menu_online) | Write | `designs.write` | Put a menu card online, or update that page |
| [`get_design_file`](#get_design_file) | Write | `designs.write` | Get the finished file |
| [`list_my_designs`](#list_my_designs) | Read | `designs.read` | See saved designs |
| [`delete_design`](#delete_design) | Sensitive write | `designs.write` | Delete a design |

**Why these classes:** `delete_design` can't be undone, so we class it as a sensitive write. `get_design_file` is a write because it makes a shareable link and can use up part of the free plan. The two update tools and `put_menu_online` replace saved details, so they carry `destructiveHint: true`, but the owner can change the details back. `put_menu_online` makes a public web page on D Menu, so it also carries `openWorldHint: true`. No tool buys anything, or sends messages to anyone.

## Setup

1. The owner connects D Menu in Muse and logs in with email and password, or makes a free account.
2. They choose "Make and change designs, and put your menu online" or "View only", and press Allow.
3. They can disconnect at any time in D Menu: account button, then Privacy.

## Rules the tools follow

- **Nothing is made up.** If the owner didn't give a year, slogan, address or price, it is left out, and the answer says which dishes have no price.
- **Veg marks** appear only when every dish is marked veg or non-veg.
- **Nothing is half done.** If one part of a request is wrong, or drawing fails, nothing is saved.
- **One online menu.** An account has one online menu. Muse never makes a second one, and never changes one that was made or edited on the D Menu website.
- **No selling.** At the free limit, the tool only says that the free plan is used up.

## The tools

### create_logo_options

Makes a new restaurant logo and returns one picture with 4 numbered choices. The logo is saved in the owner's D Menu account. Free.

- **Class:** Write
- **Side effects:** Saves a new design in the owner's account.
- **Returns:** One picture with 4 numbered choices, and the `design_id`.
- **Annotations:** `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: false`, `openWorldHint: false`

| Input | Needed | Type | Meaning |
|---|---|---|---|
| `restaurant_name` | yes | text, up to 80 | The restaurant's name, spelled as the owner wrote it. |
| `tagline` | no | text, up to 100 | The owner's own slogan. Leave out if there is none; empty text removes it. |
| `year` | no | whole number, 0 to 2999 | Year the restaurant opened, only if the owner said it. 0 removes it. |
| `symbol` | no | one of: `chefhat`, `leaf`, `cutlery`, `cloche`, `flame`, `ramen`, `burger`, `wheat`, `coffee`, `pizza` | Picture used in the logo. |
| `main_colour` | no | colour, `#rrggbb` | Main colour. As #rrggbb: turn a colour name into its code first. |
| `background_colour` | no | colour, `#rrggbb` | Background colour. As #rrggbb: turn a colour name into its code first. |
| `text_colour` | no | colour, `#rrggbb` | Text colour. As #rrggbb: turn a colour name into its code first. |

Example: `{"restaurant_name": "Raju's Hotel", "main_colour": "#15803d", "symbol": "leaf"}`

### update_logo

Picks one of the 4 numbered choices, or changes the style, colours, symbol or text of a saved logo, and returns the new picture. Free.

- **Class:** Write
- **Side effects:** Replaces the saved logo settings. The older look isn't kept.
- **Returns:** The new picture.
- **Annotations:** `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: false`, `openWorldHint: false`

| Input | Needed | Type | Meaning |
|---|---|---|---|
| `design_id` | yes | text, up to 64 | The design_id from an earlier answer. |
| `choice` | no | whole number, 1 to 4 | The number the owner chose. |
| `more_choices` | no | true or false | true shows 4 new choices. |
| `style` | no | one of: `symbol`, `initials`, `lettering`, `symbol_and_name`, `emblem`, `abstract`, `mascot` | Switch straight to this kind of logo. |
| `restaurant_name` | no | text, up to 80 | The restaurant's name, spelled as the owner wrote it. |
| `tagline` | no | text, up to 100 | The owner's own slogan. Leave out if there is none; empty text removes it. |
| `year` | no | whole number, 0 to 2999 | Year the restaurant opened, only if the owner said it. 0 removes it. |
| `symbol` | no | one of: `chefhat`, `leaf`, `cutlery`, `cloche`, `flame`, `ramen`, `burger`, `wheat`, `coffee`, `pizza` | Picture used in the logo. |
| `main_colour` | no | colour, `#rrggbb` | Main colour. As #rrggbb: turn a colour name into its code first. |
| `background_colour` | no | colour, `#rrggbb` | Background colour. As #rrggbb: turn a colour name into its code first. |
| `text_colour` | no | colour, `#rrggbb` | Text colour. As #rrggbb: turn a colour name into its code first. |

Example: `{"design_id": "...", "choice": 2, "main_colour": "#dc2626"}`

### create_menu_card

Makes a printable menu card from the owner's dishes and returns a picture of it. It is saved in the owner's D Menu account. Free. Needs restaurant_name or logo_design_id.

- **Class:** Write
- **Side effects:** Saves a new design in the owner's account.
- **Returns:** A picture of the card, the `design_id`, and a note about dishes without a price or veg tag.
- **Annotations:** `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: false`, `openWorldHint: false`

| Input | Needed | Type | Meaning |
|---|---|---|---|
| `restaurant_name` | no | text, up to 80 | The restaurant's name, spelled as the owner wrote it. |
| `sections` | yes | list, up to 40 | The menu, in the owner's order. |
| `sections` > `name` | yes | text, up to 80 | Section name, such as Drinks. |
| `sections` > `dishes` | yes | list, up to 200 | The dishes in this section. |
| `sections` > `dishes` > `name` | yes | text, up to 120 | Dish name. |
| `sections` > `dishes` > `price` | no | text, up to 20 | Only the number, such as 120, or 80/150 for half and full. Leave out when the owner didn't say it. |
| `sections` > `dishes` > `description` | no | text, up to 300 | Short description, only if the owner gave one. |
| `sections` > `dishes` > `diet` | no | one of: `veg`, `non_veg` | Only if the owner said it or it is certain. Never guess. |
| `design` | no | one of: `noir_gold`, `chalkboard`, `tv_display`, `minimal_bistro` | How the card looks: noir_gold (black and gold), chalkboard, tv_display (for a screen), minimal_bistro (light and simple). |
| `tagline` | no | text, up to 100 | The owner's own slogan. Leave out if there is none; empty text removes it. |
| `address` | no | text, up to 200 | Address, only if the owner gave it. Empty text removes it. |
| `phone` | no | text, up to 40 | Phone number, only if the owner gave it. Empty text removes it. |
| `opening_hours` | no | text, up to 80 | Opening hours, only if the owner gave them. Empty text removes them. |
| `currency` | no | text, up to 4 | Currency sign in front of prices. ₹ if not given. |
| `logo_design_id` | no | text, up to 64 | design_id of a finished D Menu logo to print on the card. Its name and colours are used too. |

Example: `{"restaurant_name": "Raju's Hotel", "design": "noir_gold", "sections": [{"name": "Drinks", "dishes": [{"name": "Tea", "price": "15", "diet": "veg"}]}]}`

### update_menu_card

Adds, changes or removes dishes on a saved menu card, or changes its design or details, and returns the new picture. Anything not mentioned stays. Free.

- **Class:** Write
- **Side effects:** Replaces the saved card. Removed dishes aren't kept.
- **Returns:** The new picture.
- **Annotations:** `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: false`, `openWorldHint: false`

| Input | Needed | Type | Meaning |
|---|---|---|---|
| `design_id` | yes | text, up to 64 | The design_id from an earlier answer. |
| `add_dishes` | no | list, up to 200 | New dishes. A new section is made if it doesn't exist yet. |
| `add_dishes` > `section` | yes | text, up to 80 | Section to add it to. |
| `add_dishes` > `name` | yes | text, up to 120 | Dish name. |
| `add_dishes` > `price` | no | text, up to 20 | Only the number, such as 120, or 80/150 for half and full. Leave out when the owner didn't say it. |
| `add_dishes` > `description` | no | text, up to 300 | Short description, only if the owner gave one. |
| `add_dishes` > `diet` | no | one of: `veg`, `non_veg` | Only if the owner said it or it is certain. Never guess. |
| `change_dishes` | no | list, up to 200 | Dishes to change. Only the given details change. |
| `change_dishes` > `name` | yes | text, up to 120 | Present name of the dish. |
| `change_dishes` > `section` | no | text, up to 80 | The section the dish is in. Needed when the same dish is in more than one. |
| `change_dishes` > `new_name` | no | text, up to 120 | New name. |
| `change_dishes` > `new_section` | no | text, up to 80 | Section to move it to. |
| `change_dishes` > `price` | no | text, up to 20 | Only the number, such as 120, or 80/150 for half and full. Leave out when the owner didn't say it. |
| `change_dishes` > `description` | no | text, up to 300 | Short description, only if the owner gave one. |
| `change_dishes` > `diet` | no | one of: `veg`, `non_veg` | Only if the owner said it or it is certain. Never guess. |
| `remove_dishes` | no | list, up to 200 | Dishes to take off the card. |
| `remove_dishes` > `name` | yes | text, up to 120 | Dish name. |
| `remove_dishes` > `section` | no | text, up to 80 | The section the dish is in. Needed when the same dish is in more than one. |
| `restaurant_name` | no | text, up to 80 | The restaurant's name, spelled as the owner wrote it. |
| `design` | no | one of: `noir_gold`, `chalkboard`, `tv_display`, `minimal_bistro` | How the card looks: noir_gold (black and gold), chalkboard, tv_display (for a screen), minimal_bistro (light and simple). |
| `tagline` | no | text, up to 100 | The owner's own slogan. Leave out if there is none; empty text removes it. |
| `address` | no | text, up to 200 | Address, only if the owner gave it. Empty text removes it. |
| `phone` | no | text, up to 40 | Phone number, only if the owner gave it. Empty text removes it. |
| `opening_hours` | no | text, up to 80 | Opening hours, only if the owner gave them. Empty text removes them. |
| `currency` | no | text, up to 4 | Currency sign in front of prices. ₹ if not given. |
| `logo_design_id` | no | text, up to 64 | design_id of a finished D Menu logo to print on the card. Its name and colours are used too. |

Example: `{"design_id": "...", "change_dishes": [{"name": "Tea", "price": "18"}], "remove_dishes": [{"name": "Coffee"}]}`

### put_menu_online

Puts a saved menu card online as a public web page for phones and returns its link, or updates that page after the card has changed. Anyone can open the page; customers can read the menu but not order. An account has one online menu, with up to 20 dishes on the free plan. Use it only when the owner asks for it.

- **Class:** Write
- **Side effects:** Makes or replaces a public web page with the restaurant's name, slogan, dishes and prices, and the address, phone number and opening hours if they are on the card. Changing the card later doesn't change the page until this tool is used again.
- **Returns:** The page's link (`url`). It stays the same when the menu is updated.
- **Annotations:** `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: true`, `openWorldHint: true`

| Input | Needed | Type | Meaning |
|---|---|---|---|
| `design_id` | yes | text, up to 64 | The design_id from an earlier answer. |
| `link` | no | text, up to 60 | Last part of the link, such as rajus-hotel, only if the owner chose one. Made from the restaurant's name if not given. The link of a menu that is already online never changes. |

Example: `{"design_id": "..."}`

### get_design_file

Gives a private link, valid for 1 hour, to the finished logo or menu card as PNG, JPG or PDF. On the free plan each new design uses one of 3 free logos or 3 free menu cards; the same design again is free. Use it only when the owner wants the file.

- **Class:** Write
- **Side effects:** Makes a temporary file. Anyone who has the link can open it for 1 hour. On the free plan, a design's first file uses one of 3 free logos or 3 free menu cards.
- **Returns:** A link (`url`) that works for 1 hour, and how many free ones are left.
- **Annotations:** `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: false`, `openWorldHint: false`

| Input | Needed | Type | Meaning |
|---|---|---|---|
| `design_id` | yes | text, up to 64 | The design_id from an earlier answer. |
| `format` | no | one of: `png`, `jpg`, `pdf` | png if not given. pdf is best for printing. |

Example: `{"design_id": "...", "format": "pdf"}`

### list_my_designs

Lists the owner's saved logos and menu cards. With a design_id it shows that design's picture and all its details. online_url is the link of a card that is online.

- **Class:** Read
- **Side effects:** None.
- **Returns:** The saved designs, newest change first. With a `design_id`: its picture and all details.
- **Annotations:** `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`

| Input | Needed | Type | Meaning |
|---|---|---|---|
| `design_id` | no | text, up to 64 | The design_id from an earlier answer. |

Example: `{}`

### delete_design

Deletes a saved logo or menu card and its download links for good. Ask the owner first. An online menu made from the card stays online. It does not give back a free download.

- **Class:** Sensitive write
- **Side effects:** Deletes the design and its links for good. A used free download isn't given back.
- **Returns:** Confirmation that it is deleted.
- **Annotations:** `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: true`, `openWorldHint: false`

| Input | Needed | Type | Meaning |
|---|---|---|---|
| `design_id` | yes | text, up to 64 | The design_id from an earlier answer. |

Example: `{"design_id": "..."}`

## Errors

Mistakes that can be put right come back as a normal tool result with `isError: true` and a plain sentence, for example:

| Situation | Message |
|---|---|
| Unknown design, or another owner's | I can't find that design. Use list_my_designs to see the saved ones. |
| Logo not chosen yet | The owner must choose one of the 4 numbered choices first. Use update_logo with their choice. |
| Dish name not found | There is no dish called Beef Cury. Did you mean: Beef Curry? |
| Free plan used up | The free plan includes 3 logos. They have all been used, so this new one can't be downloaded. ... |
| Account already has another online menu | This account already has its online menu (Raju's Hotel), and an account can have only one. ... |
| Too many dishes for the free plan | On the free plan an online menu can have up to 20 dishes. This one has 34, so it wasn't put online. |
| Link already used | The link rajus-hotel is already used by another menu. rajus-hotel-2 is free: ask the owner if they like it, or want another. |
| Drawing is down | Drawing isn't working right now. Please try again in a few minutes. |

| HTTP status | Meaning |
|---|---|
| 401 | Not connected, or the key has expired. `WWW-Authenticate` says where to log in |
| 403 | View-only connection tried to change something (`insufficient_scope`), or the request came from an unknown website |
| 413 | Message larger than 512 KB |
| 429 | Too many requests. Wait 60 seconds |

**Limits:** 40 requests a minute per owner, 200 dishes and 40 sections per card, 100 saved designs per account.

**Trying again:** repeating `list_my_designs`, `put_menu_online`, `get_design_file` or `delete_design` is safe. `get_design_file` makes a new link but doesn't use another free one. Repeating a create tool makes a second design, so check `list_my_designs` first.

## Support

Email: [info@scribbleandconnect.com](mailto:info@scribbleandconnect.com)

Phone: +91 8086 288 889
