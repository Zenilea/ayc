'use server';

import { decide } from '@ayc/db';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { NextRequest } from 'next/server';
import { identity, isAuthorized } from '@/lib/auth';
import { queueManualVideo } from '@/lib/manual-video';

async function owner() {
  const request = new NextRequest('http://localhost/curate', { headers: await headers() });
  if (!isAuthorized(request)) throw new Error('Forbidden');
  return await identity(request);
}

export async function decideCandidate(id: string, status: 'approved' | 'rejected') {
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
  revalidatePath(`/c/${course}/u/${topicId.split('.')[0]}/t/${topicId}`);
}
