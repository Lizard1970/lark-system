package com.example.lark.service;

import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.service.IService;
import com.example.lark.dto.TicketCreateDTO;
import com.example.lark.entity.Ticket;
import com.example.lark.entity.TicketComment;
import com.example.lark.vo.TicketDetailVO;
import com.example.lark.vo.TicketStatsVO;

public interface TicketService extends IService<Ticket> {

    /** 工单池：未分配的待处理工单 */
    IPage<Ticket> poolPage(Integer pageNum, Integer pageSize, String keyword, String type);

    /** 我处理的：group=active 处理中，done 已关闭 */
    IPage<Ticket> myPage(Long userId, String group,
                         Integer pageNum, Integer pageSize, String keyword, String type);

    /** 我提交的：group=all/pending/processing/closed/canceled */
    IPage<Ticket> createdPage(Long userId, String group,
                              Integer pageNum, Integer pageSize, String keyword, String type);

    /** 详情 + 流转记录 + 评论 + 权限位（currentUserId 用于算权限，可空） */
    TicketDetailVO detail(Long id, Long currentUserId);

    /** 提交工单，返回刚落库的工单（含 ticketNo） */
    Ticket create(TicketCreateDTO dto, Long userId, String username);

    /** 接单（抢单） */
    void claim(Long id, Long userId, String username);

    /** 转派 */
    void transfer(Long id, Long operatorId, String operatorName,
                  Long targetHandlerId, String remark);

    /** 关闭 */
    void close(Long id, Long operatorId, String operatorName, String remark);

    /** 撤回：仅提交人本人、且还没人接单时可用 */
    void cancel(Long id, Long userId, String username);

    /** 评论 / 追问，返回刚插入的评论 */
    TicketComment comment(Long id, Long userId, String username, String content);

    /** 概览数字 */
    TicketStatsVO stats(Long userId);
}
