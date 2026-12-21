import { describe, it, expect } from 'vitest';
import type { NeracaItem, NeracaDetail } from '@/types';
import {
  getDeliveryWeeks,
  getOngkirVK,
  getOngkirKC,
  getDifficultyValue,
  calcBaseHargaJual,
  calculateNeracaGrandTotal,
} from '@/lib/neracaUtils';

const mkItem = (over: Partial<NeracaItem> = {}): NeracaItem =>
  ({
    harga_beli: 0,
    qty: 1,
    category_vk: 'A',
    category_kc: 'X',
    difficulty: 'Easy',
    ...over,
  }) as unknown as NeracaItem;

const mkDetail = (over: Partial<NeracaDetail> = {}): Partial<NeracaDetail> =>
  ({
    ongkir_a: 0, ongkir_b: 0, ongkir_c: 0, ongkir_d: 0, ongkir_e: 0,
    ongkir_x: 0, ongkir_y: 0, ongkir_z: 0,
    difficulty_easy: 0, difficulty_medium: 0, difficulty_hard: 0, difficulty_rare: 0,
    disc: 0, ppn: 0, un_cost: 0,
    ...over,
  }) as unknown as Partial<NeracaDetail>;

describe('getDeliveryWeeks', () => {
  it('mengembalikan 0 untuk input kosong', () => {
    expect(getDeliveryWeeks('')).toBe(0);
  });
  it('mengambil angka terbesar dari rentang', () => {
    expect(getDeliveryWeeks('3-4 weeks')).toBe(4);
  });
  it('mengembalikan angka tunggal', () => {
    expect(getDeliveryWeeks('5')).toBe(5);
  });
});

describe('getOngkirVK / getOngkirKC / getDifficultyValue', () => {
  it('membaca ongkir per kategori', () => {
    const d = mkDetail({ ongkir_a: 50, ongkir_x: 70 });
    expect(getOngkirVK(d, 'A')).toBe(50);
    expect(getOngkirKC(d, 'X')).toBe(70);
    expect(getOngkirVK(d, 'Z')).toBe(0);
  });
  it('membaca bobot kesulitan', () => {
    const d = mkDetail({ difficulty_hard: 25 });
    expect(getDifficultyValue(d, 'Hard')).toBe(25);
    expect(getDifficultyValue(d, 'Unknown')).toBe(0);
  });
});

describe('calcBaseHargaJual', () => {
  it('menambahkan bobot kesulitan ke harga beli', () => {
    const item = mkItem({ harga_beli: 100 });
    const items = [item];
    const detail = mkDetail({ difficulty_easy: 10 });
    expect(calcBaseHargaJual(item, items, detail)).toBe(110);
  });

  it('mengalikan dengan qty', () => {
    const item = mkItem({ harga_beli: 100, qty: 3 });
    const items = [item];
    expect(calcBaseHargaJual(item, items, mkDetail())).toBe(300);
  });

  it('membagi ongkir rata ke item kategori yang sama', () => {
    const a = mkItem({ category_vk: 'A' });
    const b = mkItem({ category_vk: 'A' });
    const items = [a, b];
    const detail = mkDetail({ ongkir_a: 100 });
    expect(calcBaseHargaJual(a, items, detail)).toBe(50);
    expect(calcBaseHargaJual(b, items, detail)).toBe(50);
  });
});

describe('calculateNeracaGrandTotal', () => {
  it('menghitung total tanpa ppn/disc/un_cost', () => {
    const items = [mkItem({ harga_beli: 100 })];
    expect(calculateNeracaGrandTotal(items, mkDetail())).toBe(100);
  });

  it('menambahkan PPN dari harga setelah diskon', () => {
    const items = [mkItem({ harga_beli: 100 })];
    expect(calculateNeracaGrandTotal(items, mkDetail({ ppn: 11 }))).toBeCloseTo(111, 5);
  });

  it('menerapkan diskon sebelum PPN', () => {
    const items = [mkItem({ harga_beli: 100 })];
    expect(calculateNeracaGrandTotal(items, mkDetail({ disc: 10 }))).toBeCloseTo(90, 5);
  });

  it('menyebar un_cost ke seluruh item', () => {
    const items = [mkItem({ harga_beli: 100 }), mkItem({ harga_beli: 100 })];
    expect(calculateNeracaGrandTotal(items, mkDetail({ un_cost: 10 }))).toBeCloseTo(220, 5);
  });

  it('mengembalikan 0 untuk daftar kosong', () => {
    expect(calculateNeracaGrandTotal([], mkDetail({ ppn: 11 }))).toBe(0);
  });
});
