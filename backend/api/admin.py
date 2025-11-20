from django.contrib import admin

from .models import Message

@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ('role', 'text', 'created_at')
    search_fields = ('text',)
    list_filter = ('role',)
