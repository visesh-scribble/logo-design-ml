// Reading an uploaded CSV menu. Run with:  node --test tests/*.test.mjs   (in frontend/)
import test from "node:test";
import assert from "node:assert/strict";
import { parseCSVText, menuToCSV, findCurrency, readMenuText } from "../src/shared/files.js";
import { parseOcrMenuText } from "../src/shared/menuPhoto.js";

const dishes = (csv) => parseCSVText(csv).flatMap(c => c.items);

test("commas inside a quoted description do not push the price away", () => {
  const [a, b] = dishes('Item_Name_English,Item_Name_Arabic,Category,Description,Price_AED\n'
    + 'Mansaf,منسف,Main Course,"Rice, lamb, yogurt sauce",48\nHummus,حمص,Starter,Chickpea dip,14\n');
  assert.deepEqual([a.name, a.description, a.price], ["Mansaf", "Rice, lamb, yogurt sauce", "48"]);
  assert.equal(b.price, "14");
});

test("quotes, line breaks and a price with a comma inside one cell", () => {
  const [a] = dishes('\ufeffName,Description,Price\r\n"The ""Big"" Grill","Kebab,\r\nkofta","1,250"\r\n\r\n');
  assert.deepEqual([a.name, a.description, a.price], ['The "Big" Grill', "Kebab,\nkofta", "1250"]);
});

test("a stray quote inside a plain cell is kept as text", () => {
  const list = dishes('Name,Description,Price\nPizza 12" large,Cheese,300\nTea,Hot,15\n');
  assert.deepEqual(list.map(d => [d.name, d.price]), [['Pizza 12" large', "300"], ["Tea", "15"]]);
});

test("a menu downloaded as CSV can be uploaded again", () => {
  const menu = [{ name: "Mains", items: [{ name: "Grill", description: "Kebab, kofta, rice", price: "55", dietary: ["Non-Veg", "Spicy"] }] }];
  assert.deepEqual(parseCSVText(menuToCSV(menu)), menu);
});

test("the currency is read from the price heading", () => {
  for (const [heading, want] of [["Price_AED", "AED "], ["Price (Dhs.)", "AED "], ["Price $", "$"], ["price_inr", "Rs. "], ["Price ₹", "₹"], ["Cost EUR", "€"], ["Price", ""]])
    assert.equal(readMenuText(`Name,${heading}\nTea,15\n`).currency, want, heading);
});

test("without one in the heading, the currency is read from the prices, and only from there", () => {
  const menu = readMenuText("Name,Description,Price\nTea,Costs $2 abroad,Dhs. 48\nCoffee,,AED 12.50\n");
  assert.equal(menu.currency, "AED ");
  assert.deepEqual(menu.categories[0].items.map(i => i.price), ["48", "12.50"]);
  assert.equal(readMenuText("Name,Description,Price\nTea,Costs $2 abroad,48\n").currency, "");
});

test("letters inside other words are not a currency", () => {
  assert.equal(findCurrency(["Hours", "raeda", "Offers"]), "");
});

test("the dot in Rs. is not part of the price", () => {
  assert.deepEqual(dishes("Name,Price\nTea,Rs. 180\nCake,\"Rs. 1,250.50\"\nWater,free\n").map(d => d.price), ["180", "1250.50", ""]);
});

test("pasted text with AED prices", () => {
  const items = parseOcrMenuText("[Main Course]\nMansaf - Rice and lamb - AED 48\nFalafel - Dhs. 16\nHummus 14 AED").flatMap(c => c.items);
  assert.deepEqual(items.map(i => [i.name, i.description, i.price]), [["Mansaf", "Rice and lamb", "48"], ["Falafel", "", "16"], ["Hummus", "", "14"]]);
});
