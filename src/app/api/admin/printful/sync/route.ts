import { NextRequest, NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/adminAuth';
import {
  PrintfulApiError,
  getPrintfulSyncProductDetail,
  isPrintfulConfigured,
  listPrintfulSyncProducts,
  normalizePrintfulSyncProduct,
} from '@/lib/printful';
import { getSupabaseAdminClient } from '@/lib/supabaseAdmin';
import type { RackSlot } from '@/types/shop';

const VALID_RACK_SLOTS: RackSlot[] = [
  'rack_1_humor',
  'rack_2_definition',
  'wall_braap',
  'parts_shelf',
  'hard_r_originals',
  'hats_beanies',
  'motophile_partner',
  'episode_drops',
  'vip_secret_stash',
];

export async function POST(req: NextRequest) {
  const auth = await requireAdminAuth(req, { requireSecretClient: true });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!isPrintfulConfigured()) {
    return NextResponse.json(
      {
        error:
          'PRINTFUL_API_TOKEN is not configured on the server. Add your Printful Private Token to .env.local (or Vercel env vars) to sync products.',
      },
      { status: 503 },
    );
  }

  let body: { defaultRackSlot?: unknown } = {};
  try {
    const rawText = await req.text();
    if (rawText.trim()) {
      body = JSON.parse(rawText) as { defaultRackSlot?: unknown };
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const defaultRackSlot: RackSlot = VALID_RACK_SLOTS.includes(body.defaultRackSlot as RackSlot)
    ? (body.defaultRackSlot as RackSlot)
    : 'hard_r_originals';

  const adminDb = getSupabaseAdminClient()!;

  try {
    const summaries = await listPrintfulSyncProducts(500);
    const warnings: string[] = [];
    const syncedProducts: Array<Record<string, unknown>> = [];
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    // Fetch existing handles/sync IDs once to avoid unnecessary per-row scans on collisions
    const { data: existingRows, error: existingErr } = await adminDb
      .from('products')
      .select('id, handle, checkout_mode, printful_sync_product_id');

    if (existingErr) {
      return NextResponse.json({ error: existingErr.message }, { status: 500 });
    }

    const bySyncId = new Map<number, { id: string; handle: string; checkout_mode: string }>();
    const byHandle = new Map<string, { id: string; handle: string; checkout_mode: string }>();

    for (const row of existingRows ?? []) {
      const entry = {
        id: String(row.id),
        handle: String(row.handle),
        checkout_mode: String(row.checkout_mode),
      };
      byHandle.set(entry.handle, entry);
      if (row.printful_sync_product_id !== null && row.printful_sync_product_id !== undefined) {
        const numId = Number(row.printful_sync_product_id);
        if (Number.isInteger(numId) && numId > 0) {
          bySyncId.set(numId, entry);
        }
      }
    }

    const nowIso = new Date().toISOString();

    for (const summary of summaries) {
      try {
        const detail = await getPrintfulSyncProductDetail(summary.id);
        const normalized = normalizePrintfulSyncProduct(detail);

        if (normalized.variants.length === 0) {
          skippedCount += 1;
          warnings.push(`Skipped "${normalized.title}" (#${normalized.syncProductId}): 0 synced variants.`);
          continue;
        }

        const matchedBySync = bySyncId.get(normalized.syncProductId);
        const matchedByHandle = byHandle.get(normalized.handle);
        const existingMatch =
          matchedBySync ??
          (matchedByHandle && matchedByHandle.checkout_mode === 'stripe_pod'
            ? matchedByHandle
            : undefined);

        if (existingMatch) {
          const { data: updated, error: updateErr } = await adminDb
            .from('products')
            .update({
              title: normalized.title,
              price_min: normalized.priceMin,
              price_max: normalized.priceMax,
              colors: normalized.colors,
              sizes: normalized.sizes,
              image_url: normalized.imageUrl,
              printful_sync_product_id: normalized.syncProductId,
              printful_variants: normalized.variants,
              updated_at: nowIso,
            })
            .eq('id', existingMatch.id)
            .select()
            .single();

          if (updateErr) {
            warnings.push(`Failed updating "${normalized.title}": ${updateErr.message}`);
            continue;
          }

          updatedCount += 1;
          if (updated) syncedProducts.push(updated);
          bySyncId.set(normalized.syncProductId, existingMatch);
        } else {
          const candidateHandle = byHandle.has(normalized.handle)
            ? `${normalized.handle}-${normalized.syncProductId}`
            : normalized.handle;

          const resolvedRackSlot: RackSlot =
            defaultRackSlot === 'hard_r_originals'
              ? normalized.inferredRackSlot
              : defaultRackSlot;
          const resolvedCollection =
            defaultRackSlot === 'hard_r_originals'
              ? normalized.inferredCollection
              : 'Hard R Originals';
          const resolvedTags =
            resolvedRackSlot === 'hats_beanies'
              ? ['Printful', 'POD', 'Hard R Originals', 'Headwear']
              : ['Printful', 'POD', 'Hard R Originals'];

          const { data: inserted, error: insertErr } = await adminDb
            .from('products')
            .insert({
              handle: candidateHandle,
              title: normalized.title,
              collection: resolvedCollection,
              rack_slot: resolvedRackSlot,
              department: normalized.department,
              checkout_mode: 'stripe_pod',
              external_url: null,
              price_min: normalized.priceMin,
              price_max: normalized.priceMax,
              colors: normalized.colors,
              sizes: normalized.sizes,
              tags: resolvedTags,
              fit_notes: 'Printed on demand and shipped via Printful.',
              image_url: normalized.imageUrl,
              active: true,
              sort_order: normalized.inferredSortOrder,
              printful_sync_product_id: normalized.syncProductId,
              printful_variants: normalized.variants,
              updated_at: nowIso,
            })
            .select()
            .single();

          if (insertErr) {
            warnings.push(`Failed inserting "${normalized.title}": ${insertErr.message}`);
            continue;
          }

          createdCount += 1;
          if (inserted) {
            syncedProducts.push(inserted);
            const newEntry = {
              id: String(inserted.id),
              handle: candidateHandle,
              checkout_mode: 'stripe_pod',
            };
            byHandle.set(candidateHandle, newEntry);
            bySyncId.set(normalized.syncProductId, newEntry);
          }
        }
      } catch (itemErr) {
        const msg =
          itemErr instanceof PrintfulApiError
            ? `HTTP ${itemErr.status}: ${itemErr.message}`
            : itemErr instanceof Error
              ? itemErr.message
              : 'Unknown error';
        warnings.push(`Failed fetching Printful product #${summary.id} (${summary.name}): ${msg}`);
      }
    }

    return NextResponse.json({
      syncedCount: createdCount + updatedCount,
      createdCount,
      updatedCount,
      skippedCount,
      warnings,
      products: syncedProducts,
    });
  } catch (err) {
    if (err instanceof PrintfulApiError) {
      return NextResponse.json(
        { error: `Printful API HTTP ${err.status}: ${err.message}` },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to sync products from Printful.' },
      { status: 500 },
    );
  }
}
