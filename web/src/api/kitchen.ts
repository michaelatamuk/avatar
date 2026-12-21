import { request } from './http';

export interface KitchenRecipe {
  id: string;
  title: string;
  minutes: number;
  servings: number;
  used_ingredients: string[];
  missing_ingredients: string[];
  steps: string[];
  label: string;
}

export interface KitchenResult {
  label: string;
  local_only: boolean;
  ingredients: string[];
  unknown_ingredient_text: string;
  photo_note: string;
  photo_ingredients: string;
  dislikes: string[];
  max_minutes: number;
  servings: number;
  recipes: KitchenRecipe[];
  note: string;
}

export interface KitchenInfo {
  label: string;
  local_only: boolean;
  recipe_count: number;
  note: string;
}

export function kitchenInfo(): Promise<KitchenInfo> {
  return request<KitchenInfo>('/api/kitchen/info');
}

export function suggestKitchen(input: {
  ingredients: string;
  dislikes?: string;
  maxMinutes?: number;
  servings?: number;
  photo?: File | null;
}): Promise<KitchenResult> {
  const form = new FormData();
  form.append('ingredients', input.ingredients);
  form.append('dislikes', input.dislikes ?? '');
  form.append('max_minutes', String(input.maxMinutes ?? 30));
  form.append('servings', String(input.servings ?? 2));
  if (input.photo) form.append('photo', input.photo, input.photo.name);
  return request<KitchenResult>('/api/kitchen/suggest', { method: 'POST', body: form });
}
