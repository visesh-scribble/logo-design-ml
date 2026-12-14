// Food photo for each cuisine (Unsplash). Also used on the phone menu page header.
export const CUISINE_PHOTOS = {
  veg: "photo-1601050690597-df0568f70950", indian: "photo-1585937421612-70a008356fbe", chinese: "photo-1585032226651-759b368d7246",
  bistro: "photo-1512621776951-a57141f2eefd", italian: "photo-1513104890138-7c749659a591", finedining: "photo-1414235077428-338989a2e8c0",
  cafe: "photo-1509042239860-f550ce710b93", burger: "photo-1568901346375-23c9450c58cd", other: "photo-1504674900247-0877df9cc836"
};
// Restaurant interior (Unsplash): the soft blurred background behind the phone menu
export const RESTAURANT_PHOTO = "photo-1517248135467-4c7edcad34c4";
export const unsplash = (id, w) => `https://images.unsplash.com/${id}?w=${w || 400}&q=70&auto=format&fit=crop`;
