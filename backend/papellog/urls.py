from django.contrib import admin
from django.urls import path, include
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from core.observabilidade.views import metrics

urlpatterns = [
    path('admin/', admin.site.urls),
    path('metrics', metrics, name='metrics'),
    path('auth/login', TokenObtainPairView.as_view(), name='auth_login'),
    path('auth/refresh', TokenRefreshView.as_view(), name='auth_refresh'),
    path('', include('core.urls')),
    path('web/', include('core.web_urls')),
]
