'use server';

import { decide } from '@ayc/db';
import { unitOf } from '@ayc/content';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { NextRequest } from 'next/server';
import { identity, isAuthorized } from '@/lib/auth';
import { queueManualVideo } from '@/lib/manual-video';

async function owner() {
  const request = new NextRequest('http://localhost/curate', {
    headers: await headers(),
  });
  if (!isAuthorized(request)) throw new Error('Forbidden');
  return await identity(request);
}

const CANDIDATE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function decideCandidate(id: unknown, status: unknown) {
  if (
    typeof id !== 'string' ||
    !CANDIDATE_ID_PATTERN.test(id) ||
    (status !== 'approved' && status !== 'rejected')
  ) {
    throw new Error('Invalid candidate decision');
  }
  const by = await owner();
  await decide(id, status, by);
  revalidatePath('/curate');
}

export async function addManualVideo(formData: FormData) {
  const by = await owner();
  const row = await queueManualVideo(formData, by);
  if (row.status !== 'approved') await decide(row.id, 'approved', by);
  const { course, topicId } = row;
  revalidatePath('/curate');
  revalidatePath(`/c/${course}/u/${unitOf(topicId)}/t/${topicId}`);
}
