// Which dishes get a veg / non-veg mark. Run with:  node --test tests/*.test.mjs   (in frontend/)
import test from "node:test";
import assert from "node:assert/strict";
import { dietMark } from "../src/shared/diet.js";

const check = (want, lists) => lists.forEach(tags => assert.equal(dietMark(tags), want, JSON.stringify(tags)));

test("a dish nobody tagged gets no mark", () => check("", [undefined, [], [""], ["Spicy"], ["Halal", "Gluten-Free"], ["Eggless"], ["Meat-free"]]));
test("veg tags", () => check("veg", [["Veg"], ["Vegetarian"], ["Vegan", "Spicy"], ["spicy, veg"], ["Veg", "Egg-free"]]));
test("non-veg tags, however they are spelled", () =>
  check("nonveg", [["Non-Veg"], ["Non Veg"], ["nonveg"], ["Non-Vegetarian", "Spicy"], ["Chicken"], ["Lamb"], ["Contains eggs"]]));
