import { handle } from '@/lib/api-helpers';
import { currentUser } from '@/lib/auth';

export async function GET() {
  return handle(async () => {
    const user = await currentUser();
    return { user };
  });
}
