"""Model routing with retries and fallback: Gemini / OpenAI / Ollama, plus an offline demo provider."""
import logging, time
from langchain_core.messages import HumanMessage, SystemMessage
from .config import settings
from . import demo_llm


def build(spec: str):
    provider, model = spec.split(":", 1)
    common = {"temperature": 0}
    if provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(model=model, google_api_key=settings.google_api_key, timeout=settings.llm_timeout, max_retries=0, **common)
    if provider == "openai":
        from langchain_openai import ChatOpenAI
        return ChatOpenAI(model=model, api_key=settings.openai_api_key, timeout=settings.llm_timeout, max_retries=0)
    if provider == "ollama":
        from langchain_ollama import ChatOllama
        return ChatOllama(model=model, base_url=settings.ollama_base_url, **common)
    if provider == "demo":
        return None
    raise ValueError(f"Unknown provider '{provider}'")


def preload():
    """Import the configured provider libraries up front; first-time imports from several threads can race."""
    for spec in f"{settings.fast_models},{settings.strong_models}".split(","):
        try:
            build(spec.strip())
        except Exception as e:
            logging.warning("could not preload %s: %s", spec, e)


preload()


def text_of(msg) -> str:
    c = msg.content
    if isinstance(c, str):
        return c
    return "".join(p.get("text", "") if isinstance(p, dict) else str(p) for p in c)


class Router:
    def __init__(self, ctx):
        self.ctx = ctx

    def _run(self, agent: str, tier: str, system: str, user: str, tools=None, on_text=None):
        chain = (settings.strong_models if tier == "strong" else settings.fast_models).split(",")
        last = None
        for spec in (s.strip() for s in chain):
            for attempt in range(settings.llm_retries + 1):
                t0 = time.time()
                try:
                    model = build(spec)
                    if model is None:
                        msg = demo_llm.respond(agent, system, user, tools)
                        if on_text:
                            full = text_of(msg)
                            for i in range(24, len(full) + 24, 24):
                                on_text(full[:i]); time.sleep(0.02)
                    else:
                        if tools:
                            model = model.bind_tools(tools)
                        messages = [SystemMessage(system), HumanMessage(user)]
                        if on_text:
                            on_text("")  # a retry or fallback starts from a clean buffer
                            kw = {"stream_usage": True} if spec.startswith("openai:") else {}
                            msg = None
                            for chunk in model.stream(messages, **kw):
                                msg = chunk if msg is None else msg + chunk
                                on_text(text_of(msg))
                            if msg is None:
                                raise RuntimeError("Model returned an empty stream")
                        else:
                            msg = model.invoke(messages)
                    u = msg.usage_metadata or {}
                    self.ctx.tokens_in += u.get("input_tokens", 0)
                    self.ctx.tokens_out += u.get("output_tokens", 0)
                    self.ctx.log(agent, "llm", f"{spec} ({tier})", {"usage": dict(u)}, t0)
                    return msg
                except Exception as e:
                    last = e
                    logging.warning("%s attempt %s failed: %s", spec, attempt + 1, e)
                    self.ctx.log(agent, "error", f"{spec} attempt {attempt + 1} failed: {type(e).__name__}: {str(e)[:300]}", {}, t0)
                    if attempt < settings.llm_retries:
                        time.sleep(1.5 ** attempt)
        raise RuntimeError(f"All models failed. Last error: {last}")

    def text(self, agent, system, user, tier="fast", on_text=None) -> str:
        return text_of(self._run(agent, tier, system, user, on_text=on_text))

    def tool_calls(self, agent, system, user, tools, tier="fast") -> list[dict]:
        return self._run(agent, tier, system, user, tools).tool_calls
