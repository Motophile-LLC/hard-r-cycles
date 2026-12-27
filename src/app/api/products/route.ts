import { NextResponse } from 'next/server';
import { fetchActiveProductsFromStore } from '@/lib/catalogServer';

export async function GET() {
  const result = await fetchActiveProductsFromStore();
  return NextResponse.json(result);
}
