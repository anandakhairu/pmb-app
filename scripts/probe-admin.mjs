import assert from "node:assert";

async function probe() {
  const adminCookie = encodeURIComponent(JSON.stringify({
    email: "admin@demo.admitra.id",
    nama: "Panitia PMB ADMITRA",
    role: "ADMIN"
  }));

  console.log("Probing GET http://localhost:3000/admin with admin session cookie...");
  const res = await fetch("http://localhost:3000/admin", {
    headers: {
      "Cookie": `pmb_session=${adminCookie}`,
    },
  });

  console.log("Status:", res.status, res.statusText);
  const text = await res.text();
  console.log("HTML length:", text.length);
  if (res.status === 200) {
    assert(text.includes("Dashboard Analytics") || text.includes("Admin Back-Office"), "Rendered admin title");
    console.log("✅ Admin page renders cleanly with 200 OK!");
  } else {
    console.error("❌ Failed with status", res.status, text.slice(0, 500));
  }
}

probe().catch(console.error);
