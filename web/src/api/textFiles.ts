export async function fetchTextFile(url: string, errorMessage: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${errorMessage} (${response.status}).`);
  }
  return response.text();
}
