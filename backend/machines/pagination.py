from rest_framework.pagination import PageNumberPagination


class OptionalPageNumberPagination(PageNumberPagination):
    """
    Paginate responses only when the client supplies `page` or `page_size`.

    Unpaginated requests keep returning plain JSON arrays so existing clients
    (such as the Day 0 React dashboard) remain backwards-compatible, while
    clients requesting pagination receive standard DRF paginated envelopes.
    """

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100

    def paginate_queryset(self, queryset, request, view=None):
        if (
            "page" not in request.query_params
            and self.page_size_query_param not in request.query_params
        ):
            return None
        return super().paginate_queryset(queryset, request, view=view)
