// Vehicle / 3D model / gear-learning endpoints on the backend.

async function check(res: Response): Promise<unknown> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body;
}

/** Upload a .glb for the current car (or the default model when no VIN is known). */
export async function uploadModel(file: File): Promise<void> {
  await check(
    await fetch("/api/vehicle/model", {
      method: "PUT",
      headers: { "Content-Type": "model/gltf-binary" },
      body: file,
    }),
  );
}

export async function deleteModel(): Promise<void> {
  await check(await fetch("/api/vehicle/model", { method: "DELETE" }));
}

export async function resetGears(): Promise<void> {
  await check(await fetch("/api/gear/reset", { method: "POST" }));
}
