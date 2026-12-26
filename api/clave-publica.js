// Solo expone la Public Key (es pública por diseño); nunca el Access Token.
export default function handler(req, res) {
  const publicKey = process.env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY || "";
  if (!publicKey) {
    return res.status(500).json({ ok: false, error: "Falta NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY en Vercel" });
  }
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ok: true, modo: "prueba", public_key: publicKey });
}
