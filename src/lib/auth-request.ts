export async function authRequest(input: Record<string, string | boolean>) {
  const response = await fetch('/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Krahila-Request': '1' },
    body: JSON.stringify(input),
  })
  let data: { error?: string; email?: string } = {}
  try {
    data = await response.json() as { error?: string; email?: string }
  } catch {
    return { error: 'The server returned an invalid response. Please try again.' }
  }
  return response.ok ? data : { error: data.error ?? 'Something went wrong. Please try again.' }
}
