const BASE_URL_CLOUD = 'https://webmgsolutions.onrender.com';

async function main() {
  const loginRes = await fetch(`${BASE_URL_CLOUD}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@mgsolutions.pe', password: 'CambiarEsto2026!' })
  });
  const { token } = await loginRes.json();

  const res = await fetch(`${BASE_URL_CLOUD}/api/sucursales`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await res.json();
  console.log('Sucursales en Cloud:', JSON.stringify(data, null, 2));
}

main().catch(console.error);

