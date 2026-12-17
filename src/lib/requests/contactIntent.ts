import type { RequestItemInput, SourceForm } from "@/types/requestItem";

export type ContactSubject =
  | "branding"
  | "supplier"
  | "warranty"
  | "tire-selection"
  | "procurement"
  | "wheel-selection"
  | "bizon-center";

export type ContactIntent = {
  subject?: ContactSubject;
  sourceForm: SourceForm;
  title: string;
  description: string;
  formEyebrow: string;
  formHeading: string;
  summaryLabel?: string;
  item?: RequestItemInput;
};

export type TireInquiryLink = {
  id: string | number;
  slug: string;
  typeSlug: string;
  name: string;
  modelPath: string;
};

export function buildTireInquiryHref(model: TireInquiryLink): string {
  const query = [
    ["subject", "tire-selection"],
    ["modelId", String(model.id)],
    ["model", model.slug],
    ["type", model.typeSlug],
    ["modelName", model.name],
    ["modelPath", model.modelPath],
  ].map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&");
  return `/contact?${query}`;
}

function safeTireModelPath(value: string | null, typeSlug: string, modelSlug: string): string {
  const fallback = `/models/${typeSlug}/${modelSlug}`;
  if (!value) return fallback;
  try {
    const url = new URL(value, "https://bizon.invalid");
    if (url.origin !== "https://bizon.invalid" || !url.pathname.startsWith("/models/")) return fallback;
    return `${url.pathname}${url.search}`;
  } catch {
    return fallback;
  }
}

const SUBJECT_MAP: Record<ContactSubject, Omit<ContactIntent, "subject">> = {
  branding: {
    sourceForm: "branding",
    title: "Обсудить брендирование",
    description: "Опишите задачу парка — команда BIZON подготовит предметный разговор о маркировке и поставке.",
    formEyebrow: "Индивидуальное брендирование",
    formHeading: "Оставьте контакт для проекта",
    summaryLabel: "Заявка по брендированию",
  },
  supplier: {
    sourceForm: "supplier",
    title: "Стать поставщиком",
    description: "Расскажите о компании и регионе — подготовим следующий шаг по сотрудничеству.",
    formEyebrow: "Партнёрство",
    formHeading: "Оставить заявку на сотрудничество",
    summaryLabel: "Заявка на партнёрство",
  },
  warranty: {
    sourceForm: "warranty",
    title: "Обращение по гарантии",
    description: "Передайте контакт и краткий контекст — специалист уточнит процедуру и необходимые документы.",
    formEyebrow: "Гарантия",
    formHeading: "Связаться по гарантийному вопросу",
    summaryLabel: "Обращение по гарантии",
  },
  "tire-selection": {
    sourceForm: "tire_selection",
    title: "Запросить предложение по шинам",
    description: "Опишите технику и условия — специалист BIZON проверит модели, совместимость и наличие.",
    formEyebrow: "Связаться с BIZON",
    formHeading: "Обсудим вашу задачу",
    summaryLabel: "Заявка по шинам",
  },
  procurement: {
    sourceForm: "procurement",
    title: "Отправить спецификацию",
    description: "Укажите размер и количество — BIZON проверит подходящие модели, наличие и условия поставки.",
    formEyebrow: "Запрос по спецификации",
    formHeading: "Получить наличие и предложение",
    summaryLabel: "Запрос по спецификации",
  },
  "wheel-selection": {
    sourceForm: "wheel_selection",
    title: "Подбор кованых дисков",
    description: "Специалист проверит параметры автомобиля и возможность конфигурации.",
    formEyebrow: "BIZON Forged",
    formHeading: "Заявка на подбор дисков",
    summaryLabel: "Подбор дисков",
  },
  "bizon-center": {
    sourceForm: "bizon_center",
    title: "Связаться с BIZON Center",
    description: "Оставьте контакты, чтобы обсудить направление BIZON Center.",
    formEyebrow: "BIZON Center",
    formHeading: "Связаться с BIZON",
    summaryLabel: "Заявка BIZON Center",
  },
};

const GENERIC_INTENT: ContactIntent = {
  sourceForm: "contact",
  title: "Контакты",
  description: "Расчёт и консультация по шинам.",
  formEyebrow: "Связаться с BIZON",
  formHeading: "Обсудим вашу задачу",
};

function asSubject(value: string | null | undefined): ContactSubject | undefined {
  if (!value) return undefined;
  if (value in SUBJECT_MAP) return value as ContactSubject;
  return undefined;
}

/** Parse contact intent from URL search params. Unknown subjects fall back to generic contact. */
export function resolveContactIntent(source: Pick<URLSearchParams, "get">): ContactIntent {
  const modelId = source.get("modelId")?.trim();
  const modelSlug = source.get("model")?.trim();
  const modelType = source.get("type")?.trim();
  const modelName = source.get("modelName")?.trim();
  const modelPath = source.get("modelPath");
  const modelItem: RequestItemInput | undefined =
    modelId && /^\d+$/.test(modelId) && modelSlug && /^[a-z0-9][a-z0-9-]{0,119}$/i.test(modelSlug)
      && modelType && /^[a-z0-9][a-z0-9-]{0,119}$/i.test(modelType)
      ? {
          itemType: "tire",
          itemId: modelId,
          name: (modelName || modelSlug).slice(0, 200),
          slug: modelSlug,
          parentSlug: modelType,
          url: safeTireModelPath(modelPath, modelType, modelSlug),
          quantity: 1,
          priceOnRequest: true,
        }
      : undefined;
  const subject = asSubject(source.get("subject")) ?? (modelItem ? "tire-selection" : undefined);
  if (subject) {
    return { subject, ...SUBJECT_MAP[subject], ...(modelItem ? { item: modelItem } : {}) };
  }
  return GENERIC_INTENT;
}
