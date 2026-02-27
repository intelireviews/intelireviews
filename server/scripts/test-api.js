async function run() {
  console.log('=== Quick Auth + Project Members Test ===\n');

  // 1. Health (no auth)
  let r = await fetch('http://localhost:5000/api/health');
  console.log('Health:', r.status, await r.json().then(d => d.status));

  // 2. Projects with x-username
  r = await fetch('http://localhost:5000/api/projects', {
    headers: { 'x-username': 'admin@intelireviews.com' }
  });
  console.log('Projects:', r.status);
  if (r.status === 200) {
    const data = await r.json();
    console.log(`  -> ${data.length} projects, first: Id=${data[0].Id} CompanyId=${data[0].CompanyId}`);
    const pid = data[0].Id;

    // 3. New endpoints
    r = await fetch(`http://localhost:5000/api/members/for-project/${pid}`, {
      headers: { 'x-username': 'admin@intelireviews.com' }
    });
    console.log('Eligible members:', r.status);
    if (r.status === 200) {
      const eligible = await r.json();
      console.log(`  -> ${eligible.length} eligible members:`, eligible.map(m => `${m.DisplayName} (CompanyId:${m.CompanyId})`));
    } else {
      console.log('  Body:', await r.text());
    }

    r = await fetch(`http://localhost:5000/api/members/by-project/${pid}`, {
      headers: { 'x-username': 'admin@intelireviews.com' }
    });
    console.log('Assigned members:', r.status);
    if (r.status === 200) {
      const assigned = await r.json();
      console.log(`  -> ${assigned.length} assigned`);
    }

    // 4. Get members
    r = await fetch('http://localhost:5000/api/members', {
      headers: { 'x-username': 'admin@intelireviews.com' }
    });
    const members = await r.json();
    console.log(`\nAll members: ${members.length}`);
    for (const m of members) console.log(`  ${m.Id}: ${m.Email} CompanyId=${m.CompanyId}`);

    // 5. Try assigning Gabriela (CompanyId=1) to project (CompanyId=1)
    const gab = members.find(m => m.Email === 'gabrielarecalcatti@gmail.com');
    if (gab) {
      console.log(`\nAssigning ${gab.Email} (CompanyId=${gab.CompanyId}) to project ${pid}...`);
      r = await fetch(`http://localhost:5000/api/members/${gab.Id}/projects`, {
        method: 'POST',
        headers: { 'x-username': 'admin@intelireviews.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: pid, roleTemplateId: 2 }),
      });
      console.log('Assign result:', r.status);
      if (r.status < 300) console.log('  ->', await r.json());
      else console.log('  Body:', await r.text());

      // Verify
      r = await fetch(`http://localhost:5000/api/members/by-project/${pid}`, {
        headers: { 'x-username': 'admin@intelireviews.com' }
      });
      console.log('After assign:', (await r.json()).length, 'members');
    }
  } else {
    console.log('  Body:', await r.text());
  }

  console.log('\n=== Done ===');
}
run();
