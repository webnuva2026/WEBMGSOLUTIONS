import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

async function main() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'mg_solutions',
    port: Number(process.env.DB_PORT || 3306),
  });

  const [fks] = await pool.query(`
    SELECT TABLE_NAME, COLUMN_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
    FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
    WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'usuarios'
  `);
  console.log("FKs to usuarios:", fks);

  const [users] = await pool.query("SELECT id, username, email, nombre_completo FROM usuarios");
  console.log("Current local users:", users);

  await pool.end();
}

main().catch(console.error);

