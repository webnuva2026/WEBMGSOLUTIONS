const BASE_URL_CLOUD = 'https://webmgsolutions.onrender.com';

async function main() {
  const loginRes = await fetch(`${BASE_URL_CLOUD}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@mgsolutions.pe', password: 'CambiarEsto2026!' })
  });
  const { token } = await loginRes.json();

  const res = await fetch(`${BASE_URL_CLOUD}/api/modelos`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  const sampleLaptop = data.modelos.find(m => m.nombre === 'Aspire 3 A315');
  const sampleMonitor = data.modelos.find(m => m.nombre === 'TE-2476G');
  console.log('SAMPLE LAPTOP:', JSON.stringify(sampleLaptop, null, 2));
  console.log('SAMPLE MONITOR:', JSON.stringify(sampleMonitor, null, 2));
}

main().catch(console.error);

