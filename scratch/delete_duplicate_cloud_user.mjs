import dotenv from 'dotenv';
dotenv.config();

const BASE_URL_CLOUD = 'https://webmgsolutions.onrender.com';

async function main() {
  const loginRes = await fetch(`${BASE_URL_CLOUD}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@mgsolutions.pe', password: 'CambiarEsto2026!' })
  });
  const { token } = await loginRes.json();

  // 1. Asignar rol SUPERADMIN (id 7) al usuario principal de Arnold (300010)
  const updateRes = await fetch(`${BASE_URL_CLOUD}/api/usuarios/300010`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      rolId: 7,
      rol: 'SUPERADMIN'
    })
  });
  console.log('Update Arnold a SUPERADMIN (id 7):', await updateRes.json());

  // 2. Inactivar la cuenta duplicada mientras se despliega el DELETE
  const deactRes = await fetch(`${BASE_URL_CLOUD}/api/usuarios/330011/estado`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      estado: 'INACTIVO'
    })
  });
  console.log('Desactivar cuenta duplicada 330011:', await deactRes.json());
}

main().catch(console.error);
