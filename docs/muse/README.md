# D Menu on Muse: what is ready, and what the company must do

Everything in this folder is a **draft** until the company approves it. Nothing has been sent to Meta.

| File | Who it is for | What it is |
|---|---|---|
| [privacy-policy.md](privacy-policy.md) | Everyone who uses D Menu | Based on https://dmenus.com/privacy-policy.html, as the team lead asked, with changes for this app: accounts, orders and Premium payments (section 2), cookies (4), AI marketplaces (5), how long data is kept (6) and deleting an account (7). Its page is `frontend/public/privacy.html`, shown at `/privacy`. |
| [terms.md](terms.md) | Everyone who uses D Menu | Text of https://dmenus.com/terms-and-conditions.html, as the team lead asked, except sections 5 and 6: section 5 says its refund line is about food orders, and section 6 points to this app instead of the dmenus.com Pricing page (a separate project) and has the Premium price and refund rule. Its page is `frontend/public/terms.html`, shown at `/terms`. |
| [app-version/](app-version/) | The team lead | Not used. A version written for this app, with the Muse, account deletion and Premium parts the dmenus.com text doesn't have. |
| [tool-guide.md](tool-guide.md) | Meta's reviewers | What each Muse tool does. Its page is `frontend/public/muse-guide.html`, shown at `/muse-guide.html`: change both together. |
| [submission-answers.md](submission-answers.md) | The person who fills in Meta's form | Answers to copy, the data questions, and how to test. |

Words in **[SQUARE BRACKETS]** must be filled in by the company. A lawyer should read the privacy policy and the terms before they go online.

## 1. The company decides

| Question | Why it matters |
|---|---|
| What is the legal company name, address, support email and grievance contact? | They go in the policy, the terms and Meta's form. |
| How long do we keep customers' orders? | **Today they are kept until the owner deletes the account.** Meta says to keep data only as long as needed. |
| When an owner disconnects Muse, may we keep the designs made there? | **Today they stay in the owner's D Menu account** until deleted. Meta asks for data to be deleted when access is removed, so a lawyer should confirm this is fine. |
| Who runs the WhatsApp sending service, and how long does it keep phone numbers? | The policy must say so. |
| Which service will send login codes? | Until then, owners who signed up with only a phone number can't log in on the live site. |
| Should we add "Forgot password"? | There isn't one today. An owner who forgets the password needs help from support. |
| Should owners be able to take an online menu offline? | **Today they can't, except by deleting the account.** Muse can put a menu online, so Meta may ask. |
| Is the changed line about AI marketplaces in the privacy policy fine? | It now also says that Muse can put a menu online. It isn't in the dmenus.com text, so the company should approve it. |
| Should the website's veg marks and untrue lines be fixed? | Dishes without a tag get a green veg mark. Some designs print "pure ghee" or "safe home delivery". Muse doesn't use those designs. |

## 2. Find out at platform.muse.ai (after logging in)

- [ ] Can a company from India apply, and what papers are needed? (The public pages don't say.)
- [ ] Is there a fee, and how long does the review take? (The public pages don't say.)
- [ ] What is Muse's return address for login? It goes in `MUSE_REDIRECT_URIS`.
- [ ] Does Muse show pictures and open PDF links?
- [ ] Which length limits, icon sizes and screenshots does the form ask for?

## 3. Before going live (developer)

- [ ] Fill in the brackets, put the policy and terms online as public pages, and link to them from the studio and from the "Connect D Menu" page
- [ ] Paid hosting for the app, so it doesn't fall asleep, and a second service for drawing. It needs Node 22 and Chrome: see `renderer/README.md`
- [ ] Set `PUBLIC_URL`, `RENDER_URL`, `RENDER_SECRET`, `MUSE_CLIENT_ID`, `MUSE_CLIENT_SECRET` and `MUSE_REDIRECT_URIS`
- [ ] Make sure `DEMO_LOGIN` and `DEMO_PREMIUM` are **not** set
- [ ] Run the app once against a **test** MongoDB. So far only a stand-in has been used
- [ ] Make the reviewers' account: `python make_test_account.py reviewer@... --yes`, in the `restaurant-studio` folder
- [ ] Try all 8 tools in the real Muse

## 4. Send it to Meta

- [ ] Business verification and the Muse developer terms (someone allowed to sign for the company)
- [ ] The form, with the answers from [submission-answers.md](submission-answers.md)
- [ ] After approval we may write "works with Muse" in plain text. We may not use Muse's or Meta's logo, or say they recommend us

**Later versions** (QR code, orders, WhatsApp): each new tool needs Meta's approval again.
