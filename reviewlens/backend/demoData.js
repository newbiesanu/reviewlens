'use strict';
// Realistic sample product + reviews so the full pipeline is testable offline.
// v2.0: reviews carry dates spanning ~14 months — older reviews are mostly
// happy, the newest third dips (a 1★ Hinglish review, a 1★ stitching review,
// a 2★ fit review) so the quality-drop trend card is demonstrable. Two
// Hinglish reviews exercise the Hindi/Hinglish sentiment lexicon.
module.exports = {
  title: 'StrideFlex Running Shoes for Men — Lightweight, Breathable (Demo Product)',
  platform: 'Amazon',
  url: 'https://www.amazon.in/dp/DEMO123456',
  overallRating: 3.6,
  price: 2499,
  photoReviewCount: 9,
  reviews: [
    { text: 'Excellent quality and very comfortable for daily runs. Lightweight and breathable, great value for money.', rating: 5, helpful: 214, date: '2025-10-12' },
    { text: 'Good shoes overall. Soft cushioning, fits well and true to size. Delivery was fast.', rating: 4, helpful: 96, date: '2025-11-03' },
    { text: 'Best purchase this year. Premium material, durable sole, still looks new after 3 months.', rating: 5, helpful: 88, date: '2025-09-18' },
    { text: 'Comfortable but size issue — runs small, order one size up. Quality is good otherwise.', rating: 3, helpful: 157, date: '2026-05-14' },
    { text: 'Poor quality stitching, sole started coming off in a month. Disappointed, not worth the price.', rating: 1, helpful: 132, date: '2026-10-21' },
    { text: 'Amazing comfort for long walks. No pain even after 10k steps. Recommended!', rating: 5, helpful: 74, date: '2025-12-08' },
    { text: 'Decent product. Packaging was damaged but shoes were fine. Average delivery time.', rating: 3, helpful: 21, date: '2026-02-19' },
    { text: 'Great grip and stylish look. Breathable fabric keeps feet fresh. Happy with the purchase.', rating: 4, helpful: 45, date: '2026-01-25' },
    { text: 'Uncomfortable after an hour, hurts near the toes. Tight fitting for wide feet.', rating: 2, helpful: 63, date: '2026-09-27' },
    { text: 'Superb durability — using for 6 months of gym and running, still solid. Worth every rupee.', rating: 5, helpful: 59, date: '2025-10-30' },
    { text: 'Color difference from photos, looks faded already. Fades after wash too.', rating: 2, helpful: 41, date: '2026-06-11' },
    { text: 'Nice and lightweight, good for beginners. Value for money at this price.', rating: 4, helpful: 33, date: '2026-03-16' },
    { text: 'Worst experience. Fake product received, material is cheap and rough. Returned it.', rating: 1, helpful: 98, date: '2026-08-23' },
    { text: 'Perfect fit, comfortable from day one, no break-in needed. Excellent quality laces and sole.', rating: 5, helpful: 52, date: '2025-11-20' },
    { text: 'Good comfort but expensive compared to similar shoes. Overpriced by a few hundred.', rating: 3, helpful: 28, date: '2026-04-09' },
    { text: 'Fast delivery, sealed packaging, genuine original product. Very satisfied.', rating: 5, helpful: 37, date: '2025-12-27' },
    { text: 'Average. Soft at first but cushioning reduced after a month of use.', rating: 3, helpful: 19, date: '2026-07-15' },
    { text: 'Loved it! Stylish, comfortable and durable. My second pair from this brand.', rating: 5, helpful: 44, date: '2026-01-08' },
    { text: 'Late delivery by 5 days and box was dirty. Shoes themselves are good and comfortable.', rating: 3, helpful: 26, date: '2026-10-02' },
    { text: 'Great running shoes, breathable and lightweight. Good quality at a fair price.', rating: 4, helpful: 31, date: '2026-02-27' },
    { text: 'Bohot accha hai, paisa vasool product. Quality mazboot hai aur fit bhi sahi hai.', rating: 5, helpful: 67, date: '2025-11-28' },
    { text: 'Bilkul bekar hai, do hafte mein tut gaya. Paisa barbaad, return kar diya.', rating: 1, helpful: 54, date: '2026-11-02' }
  ]
};
