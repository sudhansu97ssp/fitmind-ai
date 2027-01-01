import type { FoodRegion, NutritionSource } from '@fitmind/shared';

export interface SeedFoodItem {
  name: string;
  aliases: string[];
  region: FoodRegion;
  servingSizeG: number;
  servingLabel: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  nutritionSource: NutritionSource;
}

/**
 * Curated reference entries derived from typical Indian / Odisha household
 * portions and IFCT 2017 / USDA FoodData Central composition profiles.
 * Values represent standard serving estimates and can be customized by users.
 */
export const SYSTEM_FOOD_SEED: SeedFoodItem[] = [
  // Odisha Staples
  { name: 'Dalma (Odisha Lentil & Veg Stew)', aliases: ['dalma', 'odia dalma'], region: 'odisha', servingSizeG: 200, servingLabel: '1 bowl (200g)', calories: 165, proteinG: 8.5, carbsG: 22, fatG: 4.5, fiberG: 5.5, nutritionSource: 'ifct_2017' },
  { name: 'Pakhala Bhata (Fermented Rice)', aliases: ['pakhala', 'water rice'], region: 'odisha', servingSizeG: 250, servingLabel: '1 bowl (250g)', calories: 195, proteinG: 4.2, carbsG: 42, fatG: 0.6, fiberG: 1.0, nutritionSource: 'ifct_2017' },
  { name: 'Machha Besara (Odisha Mustard Fish Curry)', aliases: ['machha besara', 'fish curry'], region: 'odisha', servingSizeG: 180, servingLabel: '1 bowl (180g)', calories: 250, proteinG: 21, carbsG: 6, fatG: 15, fiberG: 1.8, nutritionSource: 'ifct_2017' },
  { name: 'Chhena Poda (Odisha Baked Cottage Cheese)', aliases: ['chhena poda'], region: 'odisha', servingSizeG: 80, servingLabel: '1 slice (80g)', calories: 230, proteinG: 9.5, carbsG: 26, fatG: 10, fiberG: 0.5, nutritionSource: 'ifct_2017' },
  { name: 'Saga Bhaja (Stir-fried Greens)', aliases: ['saag', 'spinach fry', 'saga'], region: 'odisha', servingSizeG: 120, servingLabel: '1 cup (120g)', calories: 85, proteinG: 3.4, carbsG: 7, fatG: 4.8, fiberG: 3.2, nutritionSource: 'ifct_2017' },
  { name: 'Santula (Light Boiled Veg Curry)', aliases: ['santula', 'odia veg'], region: 'odisha', servingSizeG: 180, servingLabel: '1 bowl (180g)', calories: 110, proteinG: 3.0, carbsG: 15, fatG: 4.0, fiberG: 4.2, nutritionSource: 'ifct_2017' },
  { name: 'Mudhi (Puffed Rice, Odisha)', aliases: ['mudhi', 'murmura'], region: 'odisha', servingSizeG: 40, servingLabel: '1 cup (40g)', calories: 145, proteinG: 3.2, carbsG: 32, fatG: 0.5, fiberG: 1.2, nutritionSource: 'ifct_2017' },
  { name: 'Chhatua / Sattu Drink (Roasted Gram)', aliases: ['sattu', 'chhatua'], region: 'odisha', servingSizeG: 40, servingLabel: '40g dry (1 glass)', calories: 160, proteinG: 9.0, carbsG: 24, fatG: 2.5, fiberG: 5.0, nutritionSource: 'ifct_2017' },

  // Pan-India Essentials
  { name: 'Whole Wheat Roti / Chapati', aliases: ['roti', 'chapati', 'phulka'], region: 'pan_india', servingSizeG: 40, servingLabel: '1 medium roti', calories: 115, proteinG: 3.5, carbsG: 21, fatG: 1.8, fiberG: 3.0, nutritionSource: 'ifct_2017' },
  { name: 'Steamed White Rice', aliases: ['rice', 'chawal', 'bhata'], region: 'pan_india', servingSizeG: 150, servingLabel: '1 katori cooked (150g)', calories: 195, proteinG: 4.0, carbsG: 42, fatG: 0.4, fiberG: 0.6, nutritionSource: 'ifct_2017' },
  { name: 'Moong Dal Tadka (Yellow Lentil)', aliases: ['moong dal', 'dal', 'yellow dal'], region: 'pan_india', servingSizeG: 180, servingLabel: '1 katori (180g)', calories: 155, proteinG: 9.2, carbsG: 21, fatG: 3.8, fiberG: 4.8, nutritionSource: 'ifct_2017' },
  { name: 'Masoor Dal (Red Lentil)', aliases: ['masoor dal', 'red dal'], region: 'pan_india', servingSizeG: 180, servingLabel: '1 katori (180g)', calories: 160, proteinG: 10.0, carbsG: 22, fatG: 3.4, fiberG: 5.0, nutritionSource: 'ifct_2017' },
  { name: 'Paneer Bhurji (Scrambled Cottage Cheese)', aliases: ['paneer', 'paneer bhurji'], region: 'pan_india', servingSizeG: 120, servingLabel: '1 bowl (120g)', calories: 280, proteinG: 17.5, carbsG: 6, fatG: 20.5, fiberG: 1.2, nutritionSource: 'ifct_2017' },
  { name: 'Chana Masala (Chickpea Curry)', aliases: ['chana', 'chole', 'chickpeas'], region: 'pan_india', servingSizeG: 180, servingLabel: '1 katori (180g)', calories: 215, proteinG: 10.5, carbsG: 30, fatG: 6.0, fiberG: 7.5, nutritionSource: 'ifct_2017' },
  { name: 'Rajma Curry (Kidney Beans)', aliases: ['rajma'], region: 'pan_india', servingSizeG: 180, servingLabel: '1 katori (180g)', calories: 205, proteinG: 10.8, carbsG: 29, fatG: 4.8, fiberG: 7.2, nutritionSource: 'ifct_2017' },
  { name: 'Moong Sprouts Chaat', aliases: ['sprouts', 'moong sprouts'], region: 'pan_india', servingSizeG: 120, servingLabel: '1 bowl (120g)', calories: 110, proteinG: 8.2, carbsG: 17, fatG: 0.8, fiberG: 4.5, nutritionSource: 'ifct_2017' },
  { name: 'Besan Chilla (Gram Flour Pancake)', aliases: ['besan chilla', 'chilla'], region: 'pan_india', servingSizeG: 90, servingLabel: '1 large chilla', calories: 175, proteinG: 8.5, carbsG: 21, fatG: 6.0, fiberG: 4.0, nutritionSource: 'ifct_2017' },
  { name: 'Vegetable Poha', aliases: ['poha', 'chuda'], region: 'pan_india', servingSizeG: 180, servingLabel: '1 plate (180g)', calories: 240, proteinG: 5.0, carbsG: 42, fatG: 5.5, fiberG: 2.8, nutritionSource: 'ifct_2017' },
  { name: 'Rava Upma', aliases: ['upma', 'suji upma'], region: 'pan_india', servingSizeG: 180, servingLabel: '1 bowl (180g)', calories: 235, proteinG: 5.8, carbsG: 37, fatG: 6.8, fiberG: 2.5, nutritionSource: 'ifct_2017' },
  { name: 'Idli (Steamed Rice-Lentil Cake)', aliases: ['idli'], region: 'pan_india', servingSizeG: 80, servingLabel: '2 medium idlis', calories: 130, proteinG: 4.0, carbsG: 26, fatG: 0.8, fiberG: 1.5, nutritionSource: 'ifct_2017' },
  { name: 'Plain Dosa', aliases: ['dosa'], region: 'pan_india', servingSizeG: 100, servingLabel: '1 medium dosa', calories: 165, proteinG: 4.2, carbsG: 28, fatG: 4.0, fiberG: 1.4, nutritionSource: 'ifct_2017' },
  { name: 'Plain Curd / Dahi (Low-fat)', aliases: ['curd', 'dahi', 'yogurt'], region: 'pan_india', servingSizeG: 150, servingLabel: '1 bowl (150g)', calories: 95, proteinG: 5.5, carbsG: 7.5, fatG: 4.5, fiberG: 0, nutritionSource: 'ifct_2017' },
  { name: 'Home-style Chicken Curry', aliases: ['chicken curry', 'chicken'], region: 'pan_india', servingSizeG: 180, servingLabel: '1 bowl (180g)', calories: 265, proteinG: 27, carbsG: 7, fatG: 14, fiberG: 1.5, nutritionSource: 'ifct_2017' },
  { name: 'Moong Dal Khichdi', aliases: ['khichdi', 'khichuri'], region: 'pan_india', servingSizeG: 220, servingLabel: '1 bowl (220g)', calories: 215, proteinG: 8.5, carbsG: 35, fatG: 4.2, fiberG: 3.5, nutritionSource: 'ifct_2017' },

  // Global / Staples
  { name: 'Boiled Egg (Whole)', aliases: ['egg', 'boiled egg', 'anda'], region: 'global', servingSizeG: 50, servingLabel: '1 large egg', calories: 78, proteinG: 6.3, carbsG: 0.6, fatG: 5.3, fiberG: 0, nutritionSource: 'usda_fdc' },
  { name: 'Egg Whites (Boiled)', aliases: ['egg white'], region: 'global', servingSizeG: 66, servingLabel: '2 egg whites', calories: 34, proteinG: 7.2, carbsG: 0.5, fatG: 0.1, fiberG: 0, nutritionSource: 'usda_fdc' },
  { name: 'Rolled Oats (Dry)', aliases: ['oats', 'oatmeal'], region: 'global', servingSizeG: 40, servingLabel: '1/2 cup dry (40g)', calories: 152, proteinG: 5.3, carbsG: 27, fatG: 2.7, fiberG: 4.0, nutritionSource: 'usda_fdc' },
  { name: 'Banana (Medium)', aliases: ['banana', 'kela', 'kadali'], region: 'global', servingSizeG: 118, servingLabel: '1 medium banana', calories: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4, fiberG: 3.1, nutritionSource: 'usda_fdc' },
  { name: 'Apple (Medium)', aliases: ['apple', 'sev'], region: 'global', servingSizeG: 182, servingLabel: '1 medium apple', calories: 95, proteinG: 0.5, carbsG: 25, fatG: 0.3, fiberG: 4.4, nutritionSource: 'usda_fdc' },
  { name: 'Almonds (Raw)', aliases: ['almonds', 'badam'], region: 'global', servingSizeG: 28, servingLabel: '1 handful (~23)', calories: 164, proteinG: 6.0, carbsG: 6.1, fatG: 14.2, fiberG: 3.5, nutritionSource: 'usda_fdc' },
  { name: 'Roasted Peanuts', aliases: ['peanuts', 'badam', 'groundnut'], region: 'global', servingSizeG: 28, servingLabel: '1 small handful (28g)', calories: 166, proteinG: 6.7, carbsG: 6.0, fatG: 14.0, fiberG: 2.3, nutritionSource: 'usda_fdc' },
  { name: 'Whey Protein Isolate (1 scoop)', aliases: ['whey', 'protein powder'], region: 'global', servingSizeG: 30, servingLabel: '1 scoop (30g)', calories: 120, proteinG: 24, carbsG: 2, fatG: 1, fiberG: 0, nutritionSource: 'usda_fdc' },
  { name: 'Soy Chunks (Boiled)', aliases: ['soya chunks', 'nutrela', 'soy'], region: 'pan_india', servingSizeG: 50, servingLabel: '50g dry weight', calories: 172, proteinG: 26, carbsG: 16, fatG: 0.3, fiberG: 6.5, nutritionSource: 'ifct_2017' },
];
