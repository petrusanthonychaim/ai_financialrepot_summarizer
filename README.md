[Petrus Anthony chaim](https://petrusanthonychaim.biz.id/)

### 📜 Financial Report Summarizer: Local (Ollama) + Cloud Hybrid (IBM Granite)

This project is a web application that takes a PDF of a financial report (in Indonesian or English), extracts key information, and summarizes it into a concise, professional investment memo. It uses a **hybrid approach**, performing initial, fast summarization locally with Ollama and polishing the final output with a powerful cloud model from IBM watsonx.ai.

-----

### 💻 Features & Technology Stack

This application is built with a clean and minimal stack, prioritizing functionality over complexity.

  * **PDF to Text:** It uses `pdf2json` to reliably extract text from PDFs on the server, avoiding any browser compatibility issues.
  * **Local-First Processing:** Initial summarization is performed locally using **Ollama** with the `llama3.1:8b` model. This "map-reduce" approach creates a rough, structured JSON summary, which keeps processing fast and private.
  * **Valuation Metrics:** The application automatically computes key financial metrics like **Price-to-Book Value (PBV)** and **Price-to-Earnings (P/E) TTM** (Trailing Twelve Months), and optionally P/E ANZ (Annualized) if quarterly data is provided.
  * **Analyst-Style Polish:** The rough summary and computed metrics are sent to the **IBM watsonx.ai** cloud platform, which uses the **Granite 3 8B Instruct** model to transform the data into a polished, plain-text investment memo with a "buy-side" tone.
  * **Stack:** The project is built with **Next.js (App Router)** and **React 18**, and it intentionally avoids TypeScript and Tailwind for a simpler setup.

-----

### 🚀 Quick Start Guide

#### **0) Requirements**

Before you begin, ensure you have the following installed and configured:

  * Node.js (version 18 or newer) and npm.
  * **Ollama** installed and running on your local machine.
  * An **IBM Cloud account** with an active watsonx.ai project (e.g., in the `jp-tok` region) and access to the Granite model enabled.

#### **1) Pull the local model**

Open your terminal and pull the required Ollama model:

```bash
ollama pull llama3.1:8b
```

#### **2) Configure IBM environment variables**

Create a new file named `.env.local` in the project's root directory and add your API keys and project information:

```bash
# Local LLM
OLLAMA_BASE_URL=http://127.0.0.1:11434

# IBM watsonx.ai
IBM_API_KEY=your_ibm_api_key
IBM_REGION=jp-tok
IBM_WX_PROJECT_ID=your_project_uuid
```

-----

### ⚙️ How to Use

1.  After completing the setup, run the development server with `npm i` and then `npm run dev`.
2.  Open your browser and navigate to `http://localhost:3000`.
3.  Upload a financial report PDF.
4.  Optionally, enter the **price per share** to enable the calculation of valuation metrics.
5.  Click **Summarize**.

You'll see three distinct panels as the results are generated:

  * **Rough (Local Llama):** The raw, structured output from the initial summarization.
  * **Polished (Granite):** The final paragraph-style memo.
  * **Computed Metrics:** The calculated PBV and P/E ratios.

-----

### 💡 Under the Hood: The Workflow

The application follows a simple, yet powerful, server-side process:

1.  **PDF Parsing:** The uploaded PDF is parsed into raw text using `pdf2json`.
2.  **Local Summarization:** The text is broken into chunks, and each chunk is processed by Ollama (`llama3.1:8b`) in a "map-reduce" fashion to create a rough JSON summary.
3.  **Metrics Calculation:** Key financial figures (e.g., equity, net income) are extracted from the report to calculate PBV and P/E TTM.
4.  **Cloud Polish:** The rough summary and computed metrics are sent to IBM's Granite model, along with a specific prompt, to generate a final, professional memo.

-----

### 🔧 Customization & Troubleshooting

#### **Customization**

  * **Change Focus Points:** You can adjust the "focus points" (e.g., specific metrics to highlight) by editing the `focus` array in `src/app/page.js`.
  * **Change Output Format:** The `granitePolish()` function can be modified to request JSON output from the Granite model instead of a plain-text memo.

#### **Troubleshooting**

  * **403 Forbidden Error (Granite):** Check your IAM roles in IBM Cloud to ensure you have at least `Machine Learning Editor` access. Verify that model access is enabled for your specific region and that your `IBM_REGION` and `IBM_WX_PROJECT_ID` are correct.
  * **Ollama Connection Issues:** Ensure `ollama serve` is running and that the `OLLAMA_BASE_URL` in your `.env.local` file is correct. Make sure you've also pulled the `llama3.1:8b` model.
  * **Large PDFs:** For very large PDFs, consider raising the chunk size thresholds in `route.js` to prevent memory or timeout errors.

-----

### 🔒 Security Notes

  * **API Keys:** Your `IBM_API_KEY` is stored securely in `.env.local` and is never exposed to the client.
  * **IAM Tokens:** The short-lived IAM Bearer tokens are fetched server-side and expire after about an hour.
  * **Logging:** Avoid logging sensitive content in production environments.

-----

**Credits:**

This project was built to demonstrate a powerful hybrid AI workflow using local inference for speed and cloud services for high-quality polishing.

