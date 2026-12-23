import { refreshDashboard } from './dashboard.ts';
import { qwenReady } from './qwen.ts';
import { base, exists, join, json, root, write } from './io.ts';
import { request } from './contracts.ts';
import { locked, resume, start } from './workflow.ts';

const req = request.parse({
  ...json(join(root, 'examples/pilot-request.json')),
  voice: qwenReady() ? 'qwen:Uncle_Fu' : 'Tingting',
});
const dir = base(req.id);
await locked(req.id, async () => {
  if (!exists(join(dir, 'work/request.json'))) {
    await start(req);
    write(join(dir, 'work/plan.json'), json(join(root, 'examples/pilot.json')));
  }
  console.log(await resume(req.id));
}).finally(refreshDashboard);
