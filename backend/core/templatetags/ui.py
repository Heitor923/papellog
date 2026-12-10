"""Helpers de apresentação usados pelos templates (sem regra de negócio)."""
from django import template
from django.templatetags.static import static
from django.utils.html import format_html

register = template.Library()


@register.simple_tag
def icon(nome, classe='', label=''):
    """Renderiza um ícone do sprite Lucide hospedado em static/core/icons.

    Uso: {% icon "users" %} ou {% icon "trash-2" "icon-sm" "Excluir" %}.
    Sem `label`, o ícone é decorativo (aria-hidden).
    """
    href = f"{static('core/icons/lucide-sprite.svg')}#{nome}"
    classes = f'icon {classe}'.strip()
    if label:
        return format_html(
            '<svg class="{}" role="img" aria-label="{}" focusable="false"><use href="{}"></use></svg>',
            classes, label, href,
        )
    return format_html(
        '<svg class="{}" aria-hidden="true" focusable="false"><use href="{}"></use></svg>',
        classes, href,
    )


@register.filter
def iniciais(valor):
    """Duas iniciais de um nome, para o avatar do usuário."""
    partes = [p for p in str(valor or '').split() if p]
    if not partes:
        return '?'
    if len(partes) == 1:
        return partes[0][:2].upper()
    return (partes[0][0] + partes[-1][0]).upper()


@register.simple_tag
def proporcao(valor, maximo):
    """Percentual (0–100) de valor em relação ao máximo, para barras de ranking."""
    try:
        valor, maximo = float(valor), float(maximo)
    except (TypeError, ValueError):
        return 0
    if maximo <= 0:
        return 0
    return max(4, min(100, round(valor / maximo * 100)))
