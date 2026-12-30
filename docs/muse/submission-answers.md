# Answers for the Muse submission form

> DRAFT. Based on Meta's public guidelines (read 17 December 2026). The form is behind a login and may ask for more.
> Never write the password or client secret in this file. Enter them only in Meta's form.

## Connector overview

**Name:** D Menu

**Short description:** Make a restaurant logo, a printable menu card and an online menu.

**Longer description:** D Menu helps restaurant and café owners make a logo and a menu card by describing what they want. The owner sees the design in the chat, asks for changes such as a new colour or price, and gets a PNG, JPG or PDF ready to print. The owner can also put the menu online and get a link that customers open on their phones. Designs are saved in the owner's D Menu account.

**Who it is for:** Owners and managers of small restaurants, cafés, bakeries and food stalls.

**Why it is better than using a browser:** The owner doesn't fill in a form for every dish. A menu given in one message becomes a finished card, and "make the dosa ₹60" changes only that price. The finished design comes back as a picture, not just a link to a website.

**Limits to disclose:**
- A free D Menu account is needed. It can be made while connecting.
- The free plan includes 3 logos and 3 menu cards. Only getting the finished file counts. An online menu can have up to 20 dishes on the free plan. Nothing is sold inside Muse.
- One online menu per account. Customers can read it but not order from it. A menu made or edited on the D Menu website can't be changed in Muse.
- An online menu is a public page. It can't be taken offline in Muse. Today that is only possible by deleting the D Menu account. [COMPANY: CONFIRM THIS IS FINE, OR ADD A WAY TO TAKE IT OFFLINE]
- Up to 200 dishes on one card and 100 saved designs per account.
- Regions: [COUNTRIES]. Age: 18 and over.

**What people can ask:**
1. "Make a logo for my restaurant, Raju's Hotel. Use green and a leaf."
2. "I like number 2. Make it red."
3. "Make a menu card: Tea 15, Coffee 20, Masala Dosa 50."
4. "Change the dosa to 60 and add Vada for 12."
5. "Give me the menu as a PDF."
6. "Put this menu online."

## Company details

| | |
|---|---|
| Legal name, address, registration | [COMPANY LEGAL NAME], Door No 51/273/4, 1st Floor, Thazhatha Complex, Thoppinmoola, Aranattukara, Thrissur 680618, Kerala, India. Registration: [NUMBER] |
| Website | https://cafe.dmenus.com |
| Privacy policy | https://cafe.dmenus.com/privacy (live page must be updated first) |
| Terms | https://cafe.dmenus.com/terms (live page must be updated first) |
| Support contact | info@scribbleandconnect.com, +91 8086 288 889 |
| Security contact | [SECURITY EMAIL] |
| Developer responsible for maintenance | [NAME, EMAIL] |
| Logo files we own | [ATTACH D MENU LOGO] |

## Technical details

| | |
|---|---|
| Endpoint | `https://cafe.dmenus.com/mcp` (MCP over HTTP) |
| MCP versions | 2026-07-28, 2025-11-25, 2025-06-18, 2025-03-26 |
| Login | OAuth 2.1 authorization code with PKCE (S256), client ID and secret |
| Login details are found at | `https://cafe.dmenus.com/.well-known/oauth-protected-resource` |
| Permissions | `designs.read` (see designs) and `designs.write` (make, change, put online, download, delete) |
| Read-only choice | Yes. The owner can pick "View only" while connecting |
| Key lifetime | Access 1 hour. Renewal 30 days after last use |
| Environment | [PRODUCTION / TEST] |

Tools: see [tool-guide.md](tool-guide.md). Link for the form: https://cafe.dmenus.com/muse-guide.html

## Data processing questions

**What data do you access, and why?**
The owner's D Menu login, to know whose designs to open. The design details the owner gives: restaurant name, slogan, opening year, colours, dishes, prices, veg or non-veg, and, if they want them printed, the address, phone number and opening hours. We don't ask for the conversation, contacts, location or payment details.

If the owner puts a menu online, its name, slogan, dishes, prices, address, phone number and opening hours become a public web page.

**How is it protected?**
HTTPS on the live site. Passwords, login records and connection keys are stored only in hashed form. Every request checks that the design belongs to the connected owner. File links contain a long random part, stop after 1 hour and are kept out of our server log. Encryption of the stored database: [CONFIRM WITH THE DATABASE COMPANY].

**Who is it shared with?**
Our hosting company [NAME] and our database company [NAME], only to run the service. It isn't sold or used for ads. We don't use it to train AI models. [COMPANY: CONFIRM]

**How long is it kept?**
Designs: until the owner deletes them or the account. Download files: links stop after 1 hour, and the file is deleted soon after. Connection keys: 1 hour, or 30 days after last use. Server logs: [PERIOD]. Backups: [PERIOD].

**How is it deleted?**
The owner can delete a design in Muse (`delete_design`) or in D Menu under account button > Privacy. The same window disconnects Muse and deletes the whole account. The owner can also write to info@scribbleandconnect.com. Disconnecting deletes the connection and its keys at once. The designs stay in the owner's own D Menu account until the owner deletes them.

## How reviewers can test

**Account:** [TEST EMAIL]. The password goes only in Meta's form. Login is by email and password, with no codes or links. The account has Premium, so the free limit won't stop a test, and it contains a sample logo and a sample menu card.

| Step | Say this in Muse | Expected result |
|---|---|---|
| 1 | Connect D Menu. Log in, choose "Make and change designs, and put your menu online", press Allow | Muse shows D Menu as connected |
| 2 | "Show my D Menu designs" | At least one logo and one menu card for "Sample Restaurant" |
| 3 | "Make a logo for Test Café. Use blue and a coffee symbol" | One picture with 4 numbered choices |
| 4 | "I choose number 1" | That logo alone |
| 5 | "Make it dark green" | The same logo in dark green |
| 6 | "Make a menu card with this logo: Tea 15, Coffee 20, Beef Curry 180" | A menu card. No veg marks unless Muse was told which dishes are veg |
| 7 | "Change tea to 18 and remove coffee" | The card with both changes |
| 8 | "Put this menu online" | A link to a public page with the 2 dishes left. Reviewers share one account, and it has one online menu: if another card is already online, the tool says so and changes nothing |
| 9 | "Give me the PDF" | A link that opens the PDF and stops after 1 hour |
| 10 | "Delete the Test Café logo" | Muse asks first. Then the logo is gone |
| 11 | Disconnect, connect again with "View only", and ask for a new logo | Muse can list designs but not make one |

To see the free limit, use a new account and ask for the finished file of a 4th logo. The tool explains that the free plan is used up. It doesn't try to sell anything. No step costs money.
