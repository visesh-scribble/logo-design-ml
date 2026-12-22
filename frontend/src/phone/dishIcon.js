// A line drawing for each dish, picked from its name (then its section name). Drawn in the menu colour.
// Rules run in order and the first match wins, so "Chicken soup" is a soup and "Masala chai" is tea.
// Anything unclear gets the plate and cutlery, never a guessed photo of the wrong food.
import {
  Beef, Beer, CakeSlice, Carrot, Citrus, Coffee, Cookie, CookingPot, Croissant, CupSoda, Donut, Drumstick,
  EggFried, Fish, Flame, Ham, Hamburger, IceCreamBowl, IceCreamCone, LeafyGreen, Martini, Milk, Pizza, Popcorn,
  Salad, Sandwich, Shrimp, Soup, UtensilsCrossed, Wheat, Wine
} from "lucide-react";

const RULES = [
  [/dosa|idli|\bvada|uttapam|upma|poha/, UtensilsCrossed],
  [/soup|shorba|rasam|broth/, Soup],
  [/coffee|latte|cappuccino|espresso|mocha|americano|\btea\b|chai/, Coffee],
  [/\blime|lemon|orange|mosambi|citrus/, Citrus],
  [/milk|shake|lassi|smoothie|falooda/, Milk],
  [/beer/, Beer],
  [/wine/, Wine],
  [/cocktail|martini|margarita|mocktail/, Martini],
  [/juice|water|soda|\bcola\b|coke|pepsi|mojito|cooler|lemonade|drink|beverage/, CupSoda],
  [/ice ?cream|gelato|kulfi|sundae|softy/, IceCreamCone],
  [/cake|pastry|brownie|\btart|muffin/, CakeSlice],
  [/donut|doughnut|gulab|jamun|rasgulla|rasmalai/, Donut],
  [/cookie|biscuit/, Cookie],
  [/dessert|sweet|halwa|kheer|payasam/, IceCreamBowl],
  [/pizza/, Pizza],
  [/burger/, Hamburger],
  [/sandwich|toast|wrap|\brolls?\b|shawarma|frankie|kathi|burrito|\bsub\b/, Sandwich],
  [/croissant|puff/, Croissant],
  [/prawn|shrimp/, Shrimp],
  [/fish|seafood|crab/, Fish],
  [/\beggs?\b|omelette/, EggFried],
  [/chicken|wings|lollipop|drumstick/, Drumstick],
  [/tandoori|kebab|kabab|tikka|seekh|grill|bbq|barbecue/, Flame],
  [/biryani|pulao|rice|noodle|chow|hakka|curry|masala|\bdal\b|kofta|korma|makhan|kadai|kadhai|paneer|gravy|stew|sambar/, CookingPot],
  [/naan|roti|paratha|parotta|kulcha|chapati|bread|\bbuns?\b|\bpav\b|kothe|momo/, Wheat],
  [/salad/, Salad],
  [/palak|saag|spinach|greens/, LeafyGreen],
  [/beef|mutton|lamb|steak/, Beef],
  [/pork|\bham\b|bacon/, Ham],
  [/fries|chips|nachos|popcorn/, Popcorn],
  [/\bveg|aloo|gobi|bhindi|corn|mushroom/, Carrot]
];

const match = text => {
  const t = String(text || "").toLowerCase();
  if (!t) return null;
  const hit = RULES.find(([re]) => re.test(t));
  return hit ? hit[1] : null;
};

export function dishIcon(name, category) {
  return match(name) || match(category) || UtensilsCrossed;
}
