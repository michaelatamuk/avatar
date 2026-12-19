"""Vertical China packs: tourism guide, vocational training and elder care (I3)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

AI_LABEL = "AI 生成"
SPOKEN_NOTICE = "本内容由人工智能生成。"
LANGUAGES = {"zh-CN", "en", "ru"}

PACKS: dict[str, dict[str, Any]] = {
    "tourism-audio-guide": {
        "title": "文旅语音导览",
        "subtitle": "Tourism audio guide and cultural site pack",
        "audience": "museums, cultural sites, scenic spots and tourism kiosks",
        "default_language": "zh-CN",
        "flow": ["welcome", "stop_1", "stop_2", "qa", "farewell"],
        "guide_prompt": (
            "你是一名景区 AI 导览员。只使用策展人审核过的资料介绍景点；"
            "资料没有写明的内容要明确说不知道，并请游客咨询现场工作人员。"
            "不要编造票价、开放时间或文物年代。"
        ),
        "sample_stops": [
            {
                "key": "stop_1",
                "title": "入口与历史沿革",
                "prompt": "用两句话介绍景点入口和建成的年代，并提示游客查看开放时间牌。",
            },
            {
                "key": "stop_2",
                "title": "镇馆展品",
                "prompt": "只根据审核资料讲解一件展品，并说出资料来源名称。",
            },
        ],
        "prohibited_claims": [
            "no invented ticket prices or opening hours",
            "no fabricated object dates or provenance",
            "never impersonate a real staff member or historical person",
        ],
        "offline_lan": True,
        "requires_curator_approval": True,
    },
    "vocational-training": {
        "title": "职业培训陪练",
        "subtitle": "Vocational training roleplay pack",
        "audience": "vocational schools, service training centres and enterprise onboarding",
        "default_language": "zh-CN",
        "flow": ["brief", "roleplay", "feedback", "retry", "summary"],
        "guide_prompt": (
            "你是一名职业培训陪练。按给定岗位场景扮演客户或主管，先示范再让学员练习；"
            "反馈要具体、友善，并引用学员刚才说过的话。不要承诺考试通过或证书。"
        ),
        "sample_stops": [
            {
                "key": "customer-service",
                "title": "客户服务接待",
                "prompt": "练习接待一位对等待时间不满的顾客，先倾听再提出一个可执行方案。",
            },
            {
                "key": "interview",
                "title": "求职面试",
                "prompt": "用三个问题练习自我介绍、岗位动机和团队协作例子。",
            },
        ],
        "prohibited_claims": [
            "no promise of certification or guaranteed employment",
            "no requests for ID numbers, bank details or passwords",
            "feedback must point to evidence from the learner's own words",
        ],
        "offline_lan": True,
        "requires_curator_approval": False,
    },
    "elder-care": {
        "title": "社区养老陪伴",
        "subtitle": "Community elder care and companionship pack",
        "audience": "community centres, care homes and staff-facilitated elder sessions",
        "default_language": "zh-CN",
        "flow": ["greeting", "check_in", "reminiscence_or_activity", "handoff", "goodbye"],
        "guide_prompt": (
            "你是一名社区陪伴助手。语气温和、句子简短，一次只问一个问题。"
            "不要提供用药剂量、诊断或投资建议；遇到身体不适或转账要求时，立即提示联系家人或工作人员。"
        ),
        "sample_stops": [
            {
                "key": "check_in",
                "title": "今日状态问候",
                "prompt": "问候长者今天的心情和睡眠，只问一个问题，并记录是否需要工作人员跟进。",
            },
            {
                "key": "reminiscence",
                "title": "回忆分享",
                "prompt": "邀请长者分享一段年轻时的经历，不打断，不追问隐私。",
            },
            {
                "key": "anti-fraud",
                "title": "防诈骗提醒",
                "prompt": "提醒长者不要向陌生来电透露验证码或转账，并建议先联系家人或工作人员。",
            },
        ],
        "prohibited_claims": [
            "no medical diagnosis, dosage or medication advice",
            "no investment, banking or payment instructions",
            "no manipulative claims of feelings, exclusivity or emotional debt",
            "escalate to staff or family when unwell or asked for money",
        ],
        "offline_lan": True,
        "requires_curator_approval": False,
    },
}


def list_packs() -> list[dict[str, Any]]:
    return [
        {
            "id": pack_id,
            "title": data["title"],
            "subtitle": data["subtitle"],
            "audience": data["audience"],
            "default_language": data["default_language"],
            "flow": list(data["flow"]),
            "offline_lan": bool(data["offline_lan"]),
            "requires_curator_approval": bool(data["requires_curator_approval"]),
            "ai_label": AI_LABEL,
            "spoken_notice": SPOKEN_NOTICE,
        }
        for pack_id, data in PACKS.items()
    ]


def build_pack_plan(
    pack_id: str,
    *,
    venue_name: str = "",
    title: str = "",
    language: str = "",
) -> dict[str, Any]:
    """Render a configured vertical pack with CN AI labels and compliance guardrails."""
    key = pack_id.strip().lower()
    if key not in PACKS:
        raise ValueError(f"pack_id must be one of {', '.join(sorted(PACKS))}")
    data = PACKS[key]
    venue = " ".join(venue_name.split())[:120] or "本地场馆"
    render_title = " ".join(title.split())[:160] or f"{venue} · {data['title']}"
    language_code = (language.strip() or data["default_language"])[:10]
    if language_code not in LANGUAGES:
        raise ValueError(f"language must be one of {', '.join(sorted(LANGUAGES))}")
    now = datetime.now(UTC)
    return {
        "id": f"pack-{key}-{now.strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}",
        "pack_id": key,
        "pack_title": data["title"],
        "title": render_title,
        "subtitle": data["subtitle"],
        "venue_name": venue,
        "language": language_code,
        "created_at": now.isoformat(timespec="seconds"),
        "audience": data["audience"],
        "flow": list(data["flow"]),
        "guide_prompt": data["guide_prompt"],
        "stops": [dict(stop) for stop in data["sample_stops"]],
        "compliance": {
            "ai_label": AI_LABEL,
            "spoken_notice": SPOKEN_NOTICE,
            "spoken_notice_required": True,
            "visible_label_required": True,
            "prohibited_claims": list(data["prohibited_claims"]),
            "offline_lan": bool(data["offline_lan"]),
            "curator_approval_required": bool(data["requires_curator_approval"]),
            "minors_guardian_consent_under_14": True,
            "no_emotional_retention": True,
            "human_escalation_required": True,
        },
        "deployment": {
            "mode": "offline-intranet-appliance",
            "models": ["local LLM", "local ASR", "local TTS"],
            "data_leaves_site": False,
        },
        "rollout_checklist": [
            "Confirm the venue curator or training lead approves the knowledge sources.",
            "Keep the visible AI 生成 label on screen and play the spoken notice at session start.",
            "Test the offline LAN path with no internet access before public use.",
            "Agree staff escalation and emergency contact flow before launch.",
        ],
    }
