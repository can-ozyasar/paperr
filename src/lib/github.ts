/**
 * GitHub API Layer for Paperr
 * Handles fetching, creating, and updating Markdown and PDF files in a user's repository.
 */

// We store credentials in LocalStorage for client-side use
export const getGitHubCredentials = () => {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem("paperr_gh_token");
  const repo = localStorage.getItem("paperr_gh_repo"); // format: username/repo
  if (!token || !repo) return null;
  return { token, repo };
};

export const saveGitHubCredentials = (token: string, repo: string) => {
  if (typeof window === "undefined") return;
  localStorage.setItem("paperr_gh_token", token);
  localStorage.setItem("paperr_gh_repo", repo);
};

/**
 * Saves a markdown file to GitHub.
 * If the file exists, it updates it. If not, it creates it.
 */
export const saveNoteToGitHub = async (filename: string, content: string): Promise<boolean> => {
  const creds = getGitHubCredentials();
  if (!creds) {
    throw new Error("GitHub credentials not found. Please configure them in Settings.");
  }

  const { token, repo } = creds;
  // Make sure filename ends with .md
  const safeFilename = filename.endsWith(".md") ? filename : `${filename}.md`;
  const apiUrl = `https://api.github.com/repos/${repo}/contents/notes/${encodeURIComponent(safeFilename)}`;

  try {
    // 1. Check if file already exists to get its SHA (required for updating)
    let fileSha: string | undefined;
    const getRes = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
      },
    });

    if (getRes.ok) {
      const data = await getRes.json();
      fileSha = data.sha;
    }

    // 2. Base64 encode the content (GitHub API requires base64)
    // Use TextEncoder to properly handle UTF-8 characters (like Turkish letters)
    const bytes = new TextEncoder().encode(content);
    const base64Content = btoa(String.fromCharCode(...Array.from(bytes)));

    // 3. Create or Update the file
    const putRes = await fetch(apiUrl, {
      method: "PUT",
      keepalive: true, // Ensures request completes even if tab is closing
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: `Paperr: Update note ${safeFilename}`,
        content: base64Content,
        sha: fileSha, // Include SHA if we are updating an existing file
      }),
    });

    if (!putRes.ok) {
      const err = await putRes.json();
      throw new Error(err.message || "Failed to save to GitHub");
    }

    return true;
  } catch (error) {
    console.error("GitHub API Error:", error);
    throw error;
  }
};

/**
 * Fetches a markdown file from GitHub.
 * Returns null if not found.
 */
export const fetchNoteFromGitHub = async (filename: string): Promise<string | null> => {
  const creds = getGitHubCredentials();
  if (!creds) return null;

  const { token, repo } = creds;
  const safeFilename = filename.endsWith(".md") ? filename : `${filename}.md`;
  const apiUrl = `https://api.github.com/repos/${repo}/contents/notes/${encodeURIComponent(safeFilename)}`;

  try {
    const getRes = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
      },
    });

    if (getRes.ok) {
      const data = await getRes.json();
      const binaryString = atob(data.content.replace(/\s/g, ''));
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return new TextDecoder().decode(bytes);
    }
    return null;
  } catch (error) {
    console.error("GitHub Fetch Error:", error);
    return null;
  }
};

/**
 * Uploads a PDF file to GitHub /pdfs/ folder
 */
export const uploadPdfToGitHub = async (file: File): Promise<boolean> => {
  const creds = getGitHubCredentials();
  if (!creds) throw new Error("GitHub yetkilendirmesi bulunamadı.");

  const { token, repo } = creds;
  const safeFilename = encodeURIComponent(file.name.replace(/\s+/g, '-'));
  const apiUrl = `https://api.github.com/repos/${repo}/contents/pdfs/${safeFilename}`;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64Content = (reader.result as string).split(',')[1];
      try {
        let fileSha: string | undefined;
        const getRes = await fetch(apiUrl, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.v3+json" },
        });

        if (getRes.ok) {
          const data = await getRes.json();
          fileSha = data.sha;
        }

        const putRes = await fetch(apiUrl, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github.v3+json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: `Paperr: Yüklenen PDF ${file.name}`,
            content: base64Content,
            sha: fileSha,
          }),
        });

        if (!putRes.ok) {
          const err = await putRes.json();
          throw new Error(err.message);
        }

        resolve(true);
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

/**
 * Fetches list of PDFs from GitHub
 */
export const fetchPdfsFromGitHub = async (): Promise<{ name: string, download_url: string, path: string }[]> => {
  const creds = getGitHubCredentials();
  if (!creds) return [];

  const { token, repo } = creds;
  const apiUrl = `https://api.github.com/repos/${repo}/contents/pdfs`;

  try {
    const res = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
      },
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        return data.filter(file => file.name.endsWith('.pdf'));
      }
    }
    return [];
  } catch (error) {
    console.error("PDF Fetch Error", error);
    return [];
  }
};

/**
 * Uploads a base64 image to GitHub notes/assets/ folder
 * Returns the download_url of the uploaded image
 */
export const uploadImageToGitHub = async (base64Data: string, filename: string): Promise<string> => {
  const creds = getGitHubCredentials();
  if (!creds) throw new Error("GitHub yetkilendirmesi bulunamadı.");

  const { token, repo } = creds;
  const safeFilename = encodeURIComponent(filename.replace(/\s+/g, '-'));
  const apiUrl = `https://api.github.com/repos/${repo}/contents/notes/assets/${safeFilename}`;

  // Remove data:image/png;base64, prefix if exists
  const base64Content = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;

  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github.v3+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: `Paperr: Görsel eklendi ${filename}`,
      content: base64Content,
    }),
  });

  if (!putRes.ok) {
    const err = await putRes.json();
    throw new Error(err.message || "Görsel yüklenemedi");
  }

  const data = await putRes.json();
  return data.content.download_url;
};
